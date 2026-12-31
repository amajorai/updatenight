import { describe, expect, test } from "bun:test";
import {
	USAGE_SYNC_MAX_ROWS,
	type UsageDayRow,
	type UsageSyncBody,
} from "@updatenight/types/usage";
import type { Fetcher } from "../api.ts";
import { PRICES_AS_OF } from "./prices.ts";
import { buildDayRows } from "./rows.ts";
import { buildSyncBody, describeSyncBody, postUsageSync } from "./sync.ts";

const NOW = new Date(2026, 11, 11, 12);

const row = (day: string, project = "sample-app"): UsageDayRow => ({
	cacheReadTokens: 1,
	cacheWriteTokens: 1,
	costUsd: 0.01,
	day,
	inputTokens: 1,
	model: "claude-opus-5-5",
	outputTokens: 1,
	project,
	tool: "claude-code",
});

describe("buildSyncBody", () => {
	test("sends folder names only, never paths", () => {
		const rows = buildDayRows([
			{
				cacheReadTokens: 0,
				cacheWrite1hTokens: 0,
				cacheWriteTokens: 0,
				fast: false,
				inputTokens: 5,
				model: "gpt-5.5",
				outputTokens: 1,
				project: "sample-app",
				time: NOW.getTime(),
				tool: "codex",
				usOnly: false,
			},
		]);
		const body = buildSyncBody(rows, NOW);
		expect(body.pricesAsOf).toBe(PRICES_AS_OF);
		expect(body.rows).toHaveLength(1);
		for (const sent of body.rows) {
			expect(sent.project).not.toMatch(/[\\/]/);
		}
		expect(Object.keys(body.rows[0] ?? {}).sort()).toEqual([
			"cacheReadTokens",
			"cacheWriteTokens",
			"costUsd",
			"day",
			"inputTokens",
			"model",
			"outputTokens",
			"project",
			"tool",
		]);
	});

	test("leaves out days older than the sync window", () => {
		const body = buildSyncBody(
			[row("2025-01-01"), row("2026-12-10"), row("2026-12-11")],
			NOW,
		);
		expect(body.rows.map((sent) => sent.day)).toEqual([
			"2026-12-11",
			"2026-12-10",
		]);
	});

	test("keeps whole days, newest first, under the row limit", () => {
		const rows = [
			...Array.from({ length: USAGE_SYNC_MAX_ROWS - 1 }, (_, index) =>
				row("2026-12-11", `p${index}`),
			),
			row("2026-12-10", "a"),
			row("2026-12-10", "b"),
		];
		const body = buildSyncBody(rows, NOW);
		expect(body.rows).toHaveLength(USAGE_SYNC_MAX_ROWS - 1);
		expect(new Set(body.rows.map((sent) => sent.day))).toEqual(
			new Set(["2026-12-11"]),
		);
	});
});

describe("describeSyncBody", () => {
	test("says what goes out in one line", () => {
		const line = describeSyncBody({
			pricesAsOf: PRICES_AS_OF,
			rows: [row("2026-12-10"), row("2026-12-11"), row("2026-12-11", "x")],
		});
		expect(line).toBe(
			"Sending 3 rows · 2 days (2026-12-10 to 2026-12-11) · tools: claude-code · totals only, no prompts, code or paths",
		);
		expect(line).not.toContain("\n");
	});

	test("says that the id of the computer goes along", () => {
		const line = describeSyncBody({
			device: "3b7c1c9e-5d0a-4c55-9a53-0f5f7d1f2a01",
			pricesAsOf: PRICES_AS_OF,
			rows: [row("2026-12-11")],
		});
		expect(line).toContain(" · a random id for this computer · totals only");
	});
});

describe("postUsageSync", () => {
	const body: UsageSyncBody = {
		device: "3b7c1c9e-5d0a-4c55-9a53-0f5f7d1f2a01",
		pricesAsOf: PRICES_AS_OF,
		rows: [row("2026-12-11")],
	};

	const respond =
		(status: number, json: unknown, seen: Request[] = []): Fetcher =>
		(input, init) => {
			seen.push(new Request(input, init));
			return Promise.resolve(Response.json(json, { status }));
		};

	test("posts the body with the signed-in token", async () => {
		const seen: Request[] = [];
		const result = await postUsageSync({
			baseUrl: "https://api.example.com",
			body,
			fetcher: respond(
				200,
				{ profileUrl: "https://example.com/u/me", stored: 1 },
				seen,
			),
			token: "token-1",
		});
		expect(result).toEqual({
			profileUrl: "https://example.com/u/me",
			status: "stored",
			stored: 1,
		});
		const request = seen[0];
		expect(request?.method).toBe("POST");
		expect(request?.url).toBe("https://api.example.com/api/usage/sync");
		expect(request?.headers.get("authorization")).toBe("Bearer token-1");
		expect(await request?.json()).toEqual(body);
	});

	test("prints the server's message when sync is off", async () => {
		const result = await postUsageSync({
			baseUrl: "https://api.example.com",
			body,
			fetcher: respond(403, {
				error: "usage-sync-off",
				message: "Turn on usage sharing first.",
			}),
			token: "token-1",
		});
		expect(result).toEqual({
			message: "Turn on usage sharing first.",
			status: "off",
		});
	});

	test("accepts a private profile with no URL", async () => {
		const result = await postUsageSync({
			baseUrl: "https://api.example.com",
			body,
			fetcher: respond(200, { profileUrl: null, stored: 1 }),
			token: "token-1",
		});
		expect(result).toEqual({ profileUrl: null, status: "stored", stored: 1 });
	});

	test("asks for a new sign-in on 401 and fails on other errors", async () => {
		const options = { baseUrl: "https://api.example.com", body, token: "t" };
		await expect(
			postUsageSync({
				...options,
				fetcher: respond(401, { error: "unauthorized" }),
			}),
		).rejects.toThrow("un login");
		await expect(
			postUsageSync({ ...options, fetcher: respond(500, {}) }),
		).rejects.toThrow("Usage sync failed: 500");
	});

	test("says sync is not available when the server has it switched off", async () => {
		await expect(
			postUsageSync({
				baseUrl: "https://api.example.com",
				body,
				fetcher: respond(404, { error: "Not found" }),
				token: "t",
			}),
		).rejects.toThrow("Usage sync is not available");
	});
});
