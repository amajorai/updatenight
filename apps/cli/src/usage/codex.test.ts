import { afterAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CodexFileParser, scanCodex } from "./codex.ts";
import type { UsageEvent } from "./event.ts";

// Synthetic lines with the field layout of a Codex rollout file.
const sessionMeta = (cwd: string): string =>
	JSON.stringify({
		payload: {
			cli_version: "0.0.0",
			cwd,
			id: "session-1",
			model_provider: "openai",
			timestamp: "2026-12-01T09:59:00.000Z",
		},
		timestamp: "2026-12-01T09:59:00.000Z",
		type: "session_meta",
	});

const turnContext = (model: string, cwd: string): string =>
	JSON.stringify({
		payload: { cwd, model, turn_id: "turn-1" },
		timestamp: "2026-12-01T10:00:00.000Z",
		type: "turn_context",
	});

const usage = (input: number, cached: number, output: number) => ({
	cached_input_tokens: cached,
	input_tokens: input,
	output_tokens: output,
	reasoning_output_tokens: 1,
	total_tokens: input + output,
});

const tokenCount = (
	total: ReturnType<typeof usage>,
	last: ReturnType<typeof usage> | null,
	timestamp = "2026-12-01T10:00:05.000Z",
): string =>
	JSON.stringify({
		payload: {
			info: {
				last_token_usage: last ?? undefined,
				model_context_window: 258_400,
				total_token_usage: total,
			},
			rate_limits: null,
			type: "token_count",
		},
		timestamp,
		type: "event_msg",
	});

const parseAll = (lines: readonly string[]): UsageEvent[] => {
	const parser = new CodexFileParser();
	return lines.flatMap((line) => parser.line(line) ?? []);
};

describe("CodexFileParser", () => {
	test("counts each request from last_token_usage, cached input as cache reads", () => {
		const events = parseAll([
			sessionMeta("/home/dev/code/first"),
			turnContext("gpt-5.5", "/home/dev/code/sample-app"),
			tokenCount(usage(1000, 200, 50), usage(1000, 200, 50)),
			tokenCount(usage(2500, 1200, 80), usage(1500, 1000, 30)),
		]);
		expect(events).toHaveLength(2);
		expect(events[1]).toMatchObject({
			cacheReadTokens: 1000,
			cacheWriteTokens: 0,
			inputTokens: 500,
			model: "gpt-5.5",
			outputTokens: 30,
			project: "sample-app",
			tool: "codex",
		});
	});

	test("skips a repeated running total and token counts without info", () => {
		const total = usage(1000, 0, 50);
		const events = parseAll([
			turnContext("gpt-5.5", "C:\\code\\sample-app"),
			JSON.stringify({
				payload: { info: null, type: "token_count" },
				timestamp: "2026-12-01T10:00:01.000Z",
				type: "event_msg",
			}),
			tokenCount(total, total),
			tokenCount(total, total),
			"{broken",
		]);
		expect(events).toHaveLength(1);
		expect(events[0]?.project).toBe("sample-app");
	});

	test("falls back to the change in the running total", () => {
		const events = parseAll([
			turnContext("gpt-5.5", "/srv/app"),
			tokenCount(usage(100, 0, 10), null),
			tokenCount(usage(300, 50, 30), null),
		]);
		expect(events.map((event) => event.inputTokens)).toEqual([100, 150]);
		expect(events.map((event) => event.outputTokens)).toEqual([10, 20]);
	});

	test("uses the session folder when no turn context says otherwise", () => {
		const events = parseAll([
			sessionMeta("/home/dev/code/meta-app"),
			tokenCount(usage(10, 0, 1), usage(10, 0, 1)),
		]);
		expect(events[0]).toMatchObject({ model: "unknown", project: "meta-app" });
	});
});

describe("scanCodex", () => {
	const homes: string[] = [];
	afterAll(async () => {
		await Promise.all(
			homes.map((home) => rm(home, { force: true, recursive: true })),
		);
	});

	test("reads rollout files under the dated folders", async () => {
		const home = await mkdtemp(join(tmpdir(), "un-usage-codex-"));
		homes.push(home);
		const folder = join(home, ".codex", "sessions", "2026", "12", "01");
		await mkdir(folder, { recursive: true });
		await writeFile(
			join(folder, "rollout-2026-12-01T10-00-00-abc.jsonl"),
			[
				sessionMeta("/home/dev/code/sample-app"),
				turnContext("gpt-5.5", "/home/dev/code/sample-app"),
				tokenCount(usage(100, 0, 10), usage(100, 0, 10)),
			].join("\n"),
		);
		await writeFile(
			join(folder, "notes.jsonl"),
			tokenCount(usage(1, 0, 1), null),
		);
		const events = await scanCodex(home, 0);
		expect(events).toHaveLength(1);
		expect(events[0]?.inputTokens).toBe(100);
	});
});
