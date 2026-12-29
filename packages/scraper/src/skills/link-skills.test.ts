import { describe, expect, mock, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { DiscordFetchDeps } from "../bulk/discord-source.ts";
import type { TelegramRelayPost } from "../bulk/telegram-source.ts";
import { fakeCheck } from "./skills.fixtures.ts";

// No key is set, so a skill without injected readers must say which is missing.
mock.module("@updatenight/env/server", () => ({ env: {} }));
const { runDiscordLinkSkill } = await import("./discord-link.ts");
const { runTelegramLinkSkill } = await import("./telegram-link.ts");
const { SkillInputError } = await import("./input.ts");
const { runSkillCommand } = await import("./cli.ts");

const MESSAGE_LINK = "https://discord.com/channels/11/22/33";
const RELAY_CHANNELS_RE = /one of: news, vault/;
const NOT_IN_RELAY_RE = /not in the Telegram relay/;

describe("discord-link", () => {
	function discord(response: () => Response) {
		const calls: string[] = [];
		const deps: DiscordFetchDeps = {
			fetch: (url) => {
				calls.push(url);
				return Promise.resolve(response());
			},
			sleep: () => Promise.resolve(),
			token: "fixture-token",
		};
		return { calls, deps };
	}

	test("reads the one message and gives its links", async () => {
		const { calls, deps } = discord(() =>
			Response.json({
				content:
					"New: https://mastra.ai/?utm_source=x and https://inside.example",
				embeds: [{ title: "Repo", url: "https://github.com/Mastra-AI/mastra" }],
				id: "33",
				timestamp: "2026-12-01T00:00:00.000Z",
			})
		);
		const result = await runDiscordLinkSkill(
			{ url: MESSAGE_LINK },
			{ checkUrl: fakeCheck("inside.example"), discord: deps }
		);
		expect(calls).toEqual([
			"https://discord.com/api/v10/channels/22/messages/33",
		]);
		expect(result).toEqual({
			skipped: [
				{ reason: "not a public address", url: "https://inside.example" },
			],
			urls: ["https://mastra.ai", "https://github.com/mastra-ai/mastra"],
		});
	});

	test("an answer that is not OK is an error, not an empty result", async () => {
		const { deps } = discord(() => new Response(null, { status: 404 }));
		await expect(
			runDiscordLinkSkill({ url: MESSAGE_LINK }, { discord: deps })
		).rejects.toThrow("Discord API error 404");
	});

	test("a missing bot token is named", async () => {
		await expect(runDiscordLinkSkill({ url: MESSAGE_LINK })).rejects.toThrow(
			"DISCORD_BOT_TOKEN not set"
		);
	});

	test("other links are refused", async () => {
		for (const url of [
			"https://discord.com/channels/@me/22/33",
			"https://discord.com/channels/11/22",
			"https://discord.com.evil.example/channels/11/22/33",
			"https://discord.gg/abc",
		]) {
			await expect(runDiscordLinkSkill({ url })).rejects.toThrow(
				SkillInputError
			);
		}
	});
});

describe("telegram-link", () => {
	const post = (channel: string, urls: string[]): TelegramRelayPost => ({
		channel,
		message_id: 7,
		posted_at: "2026-12-01T00:00:00.000Z",
		text: "A post",
		urls,
	});
	const deps = {
		checkUrl: fakeCheck(),
		fetchPosts: () =>
			Promise.resolve([
				post("news", ["https://mastra.ai"]),
				post("vault", ["https://other.example"]),
			]),
	};

	test("gives the links of the post in the channel of the link", async () => {
		expect(
			await runTelegramLinkSkill({ url: "https://t.me/News/7" }, deps)
		).toEqual({ skipped: [], urls: ["https://mastra.ai"] });
	});

	test("channel says which relay channel the link belongs to", async () => {
		for (const url of [
			"https://t.me/some_name/7",
			"https://t.me/c/123456/7?single",
		]) {
			expect(
				await runTelegramLinkSkill({ channel: "vault", url }, deps)
			).toEqual({ skipped: [], urls: ["https://other.example"] });
		}
	});

	test("a post is never picked by its number alone", async () => {
		await expect(
			runTelegramLinkSkill({ url: "https://t.me/some_name/7" }, deps)
		).rejects.toThrow(RELAY_CHANNELS_RE);
		await expect(
			runTelegramLinkSkill({ url: "https://t.me/news/8" }, deps)
		).rejects.toThrow(NOT_IN_RELAY_RE);
	});

	test("missing relay settings are named", async () => {
		await expect(
			runTelegramLinkSkill({ url: "https://t.me/news/7" })
		).rejects.toThrow("TG_RELAY_URL or TG_RELAY_TOKEN not set");
	});

	test("other links are refused", async () => {
		for (const url of ["https://t.me/news", "https://example.com/news/7"]) {
			await expect(runTelegramLinkSkill({ url }, deps)).rejects.toThrow(
				SkillInputError
			);
		}
	});
});

describe("the skill folders and the command line", () => {
	const names = [
		"bulk-text",
		"discord-link",
		"github-stars",
		"single-url",
		"telegram-link",
	];

	test("every SKILL.md has its folder name, a description and its command", async () => {
		for (const name of names) {
			const file = join(
				import.meta.dir,
				"..",
				"..",
				"skills",
				name,
				"SKILL.md"
			);
			const lines = (await readFile(file, "utf8")).split("\n");
			const end = lines.indexOf("---", 1);
			const front = lines.slice(1, end).map((line) => line.trim());
			expect(lines[0]?.trim()).toBe("---");
			expect(front).toContain(`name: ${name}`);
			expect(front.some((line) => line.startsWith("description: "))).toBe(true);
			expect(lines.join("\n")).toContain(`skills/cli.ts ${name} `);
		}
	});

	test("every skill has a command, and a wrong call shows the usage", async () => {
		// Each value is refused by the skill itself, so its command exists.
		for (const name of names.filter((known) => known !== "bulk-text")) {
			await expect(runSkillCommand([name, "nonsense"])).rejects.toThrow(
				"url must be"
			);
		}
		await expect(runSkillCommand(["single-url"])).rejects.toThrow("Usage:");
		await expect(runSkillCommand(["other", "x"])).rejects.toThrow(
			'Unknown skill "other"'
		);
	});
});
