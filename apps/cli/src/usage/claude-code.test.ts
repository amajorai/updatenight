import { afterAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	ClaudeCodeDeduper,
	parseClaudeCodeLine,
	scanClaudeCode,
} from "./claude-code.ts";

// Synthetic lines with the field layout of a Claude Code transcript.
const assistantLine = (
	overrides: {
		id?: string;
		requestId?: string;
		model?: string;
		output?: number;
		cwd?: string;
		timestamp?: string;
		oneHour?: number;
	} = {},
): string =>
	JSON.stringify({
		cwd: overrides.cwd ?? "/home/dev/code/sample-app",
		message: {
			content: [{ text: "synthetic", type: "text" }],
			id: overrides.id ?? "msg_a",
			model: overrides.model ?? "claude-opus-5-5",
			role: "assistant",
			usage: {
				cache_creation: {
					ephemeral_1h_input_tokens: overrides.oneHour ?? 0,
					ephemeral_5m_input_tokens: 40 - (overrides.oneHour ?? 0),
				},
				cache_creation_input_tokens: 40,
				cache_read_input_tokens: 1000,
				inference_geo: "global",
				input_tokens: 3,
				output_tokens: overrides.output ?? 7,
				service_tier: "standard",
				speed: "standard",
			},
		},
		requestId: overrides.requestId ?? "req_a",
		sessionId: "session-1",
		timestamp: overrides.timestamp ?? "2026-12-01T10:00:00.000Z",
		type: "assistant",
	});

describe("parseClaudeCodeLine", () => {
	test("reads usage, model, time and the folder name", () => {
		const record = parseClaudeCodeLine(assistantLine({ oneHour: 10 }));
		expect(record?.key).toBe("msg_a:req_a");
		expect(record?.event).toEqual({
			cacheReadTokens: 1000,
			cacheWrite1hTokens: 10,
			cacheWriteTokens: 40,
			fast: false,
			inputTokens: 3,
			model: "claude-opus-5-5",
			outputTokens: 7,
			project: "sample-app",
			time: Date.parse("2026-12-01T10:00:00.000Z"),
			tool: "claude-code",
			usOnly: false,
		});
	});

	test("keeps only the last folder of a Windows path", () => {
		const record = parseClaudeCodeLine(
			assistantLine({ cwd: "D:\\Work\\Clients\\acme-site" }),
		);
		expect(record?.event.project).toBe("acme-site");
		const root = parseClaudeCodeLine(assistantLine({ cwd: "C:\\" }));
		expect(root?.event.project).toBe("C");
		expect(parseClaudeCodeLine(assistantLine({ cwd: "" }))?.event.project).toBe(
			"unknown",
		);
	});

	test("skips user lines, synthetic messages and bad lines", () => {
		expect(
			parseClaudeCodeLine(
				JSON.stringify({ message: { usage: {} }, type: "user" }),
			),
		).toBeNull();
		expect(
			parseClaudeCodeLine(assistantLine({ model: "<synthetic>" })),
		).toBeNull();
		expect(parseClaudeCodeLine('{"type":"assistant","usage":')).toBeNull();
		expect(parseClaudeCodeLine("")).toBeNull();
	});
});

describe("ClaudeCodeDeduper", () => {
	test("counts lines of one request once, keeping the fullest count", () => {
		const deduper = new ClaudeCodeDeduper();
		for (const line of [
			assistantLine({ output: 2 }),
			assistantLine({ output: 9 }),
			assistantLine({ output: 9 }),
			assistantLine({ id: "msg_b", requestId: "req_b" }),
		]) {
			const record = parseClaudeCodeLine(line);
			if (record) {
				deduper.add(record);
			}
		}
		const events = deduper.events();
		expect(events).toHaveLength(2);
		expect(events.map((event) => event.outputTokens).sort()).toEqual([7, 9]);
	});
});

describe("scanClaudeCode", () => {
	const homes: string[] = [];
	afterAll(async () => {
		await Promise.all(
			homes.map((home) => rm(home, { force: true, recursive: true })),
		);
	});

	test("reads every transcript and counts a copied request once", async () => {
		const home = await mkdtemp(join(tmpdir(), "un-usage-claude-"));
		homes.push(home);
		const folder = join(home, ".claude", "projects", "-home-dev-sample-app");
		await mkdir(join(folder, "session-1", "subagents"), { recursive: true });
		await writeFile(
			join(folder, "session-1.jsonl"),
			[assistantLine(), "not json", assistantLine({ id: "msg_b" })].join("\n"),
		);
		// A resumed session repeats an earlier request in a new file.
		await writeFile(
			join(folder, "session-2.jsonl"),
			`${assistantLine()}\n${assistantLine({ id: "msg_c", timestamp: "2020-01-01T00:00:00.000Z" })}\n`,
		);
		await writeFile(
			join(folder, "session-1", "subagents", "agent-1.jsonl"),
			assistantLine({ id: "msg_d" }),
		);
		const events = await scanClaudeCode(
			home,
			Date.parse("2026-11-01T00:00:00.000Z"),
		);
		expect(events).toHaveLength(3);
	});

	test("returns nothing when Claude Code was never used", async () => {
		const home = await mkdtemp(join(tmpdir(), "un-usage-empty-"));
		homes.push(home);
		expect(await scanClaudeCode(home, 0)).toEqual([]);
	});
});
