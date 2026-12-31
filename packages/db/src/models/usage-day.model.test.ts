import { describe, expect, it } from "bun:test";
import { BuilderProfile } from "./builder-profile.model";
import { UsageDay } from "./usage-day.model";

const totals = {
	cacheReadTokens: 0,
	cacheWriteTokens: 0,
	costUsd: 0,
	inputTokens: 1,
	outputTokens: 1,
};

describe("token usage storage", () => {
	it("keeps one row per owner, computer, day, tool, model and project", () => {
		const unique = UsageDay.schema
			.indexes()
			.filter(([, options]) => options?.unique)
			.map(([keys]) => Object.keys(keys));

		expect(unique).toEqual([
			["userId", "device", "day", "tool", "model", "project"],
		]);
	});

	it("stores a row without a computer as an empty text", () => {
		const row = new UsageDay({
			...totals,
			day: "2026-12-11",
			model: "m",
			tool: "codex",
			userId: "user-ada",
		});

		expect(row.validateSync()).toBeUndefined();
		expect(row.get("device")).toBe("");
	});

	it("indexes the day for the leaderboard of a day or a week", () => {
		const keys = UsageDay.schema
			.indexes()
			.map(([indexKeys]) => JSON.stringify(indexKeys));

		expect(keys).toContain(JSON.stringify({ day: 1 }));
	});

	it("keeps sharing and the leaderboard off until the owner turns them on", () => {
		const profile = new BuilderProfile({
			displayName: "Ada",
			handle: "ada",
			userId: "user-ada",
		});

		expect(profile.get("usageSharing")).toBe(false);
		expect(profile.get("usageOnLeaderboard")).toBe(false);
	});

	it("refuses a tool the CLI does not read", () => {
		const row = new UsageDay({
			...totals,
			day: "2026-12-11",
			model: "m",
			tool: "notepad",
			userId: "user-ada",
		});

		expect(row.validateSync()?.errors.tool).toBeDefined();
	});
});
