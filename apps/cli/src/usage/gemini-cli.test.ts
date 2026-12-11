import { afterAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GeminiChatReader, scanGeminiCli } from "./gemini-cli.ts";

// Synthetic records with the field layout of a Gemini CLI chat file.
const metadata = {
	kind: "main",
	lastUpdated: "2026-12-01T10:00:00.000Z",
	projectHash: "0".repeat(64),
	sessionId: "session-1",
	startTime: "2026-12-01T10:00:00.000Z",
};

const userMessage = {
	content: [{ text: "synthetic" }],
	id: "m1",
	timestamp: "2026-12-01T10:00:00.000Z",
	type: "user",
};

const reply = (id: string, input: number, output: number) => ({
	content: "synthetic",
	id,
	model: "gemini-3-pro",
	timestamp: "2026-12-01T10:00:05.000Z",
	tokens: { cached: 40, input, output, thoughts: 5, tool: 2, total: 0 },
	type: "gemini",
});

describe("GeminiChatReader", () => {
	test("reads replies and lets a rewritten message replace the first copy", () => {
		const reader = new GeminiChatReader();
		for (const record of [
			metadata,
			{ $set: { lastUpdated: "x", messages: [userMessage] } },
			reply("m2", 100, 1),
			reply("m2", 100, 20),
			{ $patch: { id: "m2", updates: [] } },
			{ $rewindTo: "m9" },
			null,
		]) {
			reader.record(record);
		}
		const replies = [...reader.replies("sample-app").values()];
		expect(replies).toEqual([
			{
				cacheReadTokens: 40,
				cacheWrite1hTokens: 0,
				cacheWriteTokens: 0,
				fast: false,
				inputTokens: 62,
				model: "gemini-3-pro",
				outputTokens: 25,
				project: "sample-app",
				time: Date.parse("2026-12-01T10:00:05.000Z"),
				tool: "gemini-cli",
				usOnly: false,
			},
		]);
	});

	test("reads the older single-object session file", () => {
		const reader = new GeminiChatReader();
		reader.record({ ...metadata, messages: [userMessage, reply("m2", 50, 3)] });
		expect(reader.replies("unknown").size).toBe(1);
	});
});

describe("scanGeminiCli", () => {
	const homes: string[] = [];
	afterAll(async () => {
		await Promise.all(
			homes.map((home) => rm(home, { force: true, recursive: true })),
		);
	});

	test("takes the project from .project_root, or unknown", async () => {
		const home = await mkdtemp(join(tmpdir(), "un-usage-gemini-"));
		homes.push(home);
		const named = join(home, ".gemini", "tmp", "a".repeat(64));
		const unnamed = join(home, ".gemini", "tmp", "b".repeat(64));
		await mkdir(join(named, "chats"), { recursive: true });
		await mkdir(join(unnamed, "chats"), { recursive: true });
		await writeFile(
			join(named, ".project_root"),
			"/home/dev/code/sample-app\n",
		);
		await writeFile(
			join(named, "chats", "session-2026-12-01T10-00-aaaa.jsonl"),
			[metadata, userMessage, reply("m2", 100, 1), reply("m2", 100, 20)]
				.map((record) => JSON.stringify(record))
				.join("\n"),
		);
		await writeFile(
			join(unnamed, "chats", "session-2026-12-01T11-00-bbbb.json"),
			JSON.stringify({
				...metadata,
				messages: [reply("m7", 10, 1)],
				sessionId: "session-2",
			}),
		);
		const events = await scanGeminiCli(home, 0);
		expect(events.map((event) => event.project).sort()).toEqual([
			"sample-app",
			"unknown",
		]);
		expect(
			events.find((event) => event.project === "sample-app")?.outputTokens,
		).toBe(25);
	});
});
