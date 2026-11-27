import { describe, expect, test } from "bun:test";
import {
	type DiscordApiMessage,
	type DiscordFetchDeps,
	fetchDiscordChannelHistory,
	fetchDiscordMessages,
	parseChannelIds,
} from "./discord-source.ts";
import { collectShares, mergePayload, type SourceMessage } from "./shares.ts";
import {
	parseRelayResponse,
	parseTelegramExport,
	relayPostsToSources,
} from "./telegram-source.ts";

function message(id: number, content = ""): DiscordApiMessage {
	return {
		id: String(id),
		content,
		timestamp: new Date(Date.UTC(2025, 0, 1) + id * 1000).toISOString(),
		author: { username: "someone" },
	};
}

function fakeDiscord(
	history: DiscordApiMessage[],
	options: { rateLimitOnce?: boolean } = {}
) {
	const calls: string[] = [];
	const sleeps: number[] = [];
	let limited = false;
	const deps: DiscordFetchDeps = {
		token: "fixture-bot-credential",
		sleep: (ms) => {
			sleeps.push(ms);
			return Promise.resolve();
		},
		fetch: (url, init) => {
			calls.push(url);
			expect(new Headers(init.headers).get("authorization")).toBe(
				"Bot fixture-bot-credential"
			);
			const parsed = new URL(url);
			if (!parsed.pathname.endsWith("/messages")) {
				return Promise.resolve(Response.json({ name: "tools" }));
			}
			if (options.rateLimitOnce && !limited) {
				limited = true;
				return Promise.resolve(
					Response.json({ retry_after: 1.5 }, { status: 429 })
				);
			}
			const limit = Number(parsed.searchParams.get("limit"));
			const before = parsed.searchParams.get("before");
			const start = before
				? history.findIndex((item) => item.id === before) + 1
				: 0;
			return Promise.resolve(
				Response.json(history.slice(start, start + limit))
			);
		},
	};
	return { calls, deps, sleeps };
}

describe("Discord history", () => {
	const history = Array.from({ length: 250 }, (_, index) =>
		message(1000 - index, `link https://example.com/${index}`)
	);

	test("pages with the before cursor until a short page", async () => {
		const { calls, deps } = fakeDiscord(history);
		const fetched = await fetchDiscordChannelHistory("42", deps);
		expect(fetched).toHaveLength(250);
		expect(calls).toHaveLength(3);
		expect(new URL(calls[0] ?? "").searchParams.has("before")).toBe(false);
		expect(new URL(calls[1] ?? "").searchParams.get("before")).toBe("901");
		expect(new URL(calls[2] ?? "").searchParams.get("before")).toBe("801");
	});

	test("ends on an empty page when the history is a multiple of 100", async () => {
		const { calls, deps } = fakeDiscord(history.slice(0, 200));
		expect(await fetchDiscordChannelHistory("42", deps)).toHaveLength(200);
		expect(calls).toHaveLength(3);
	});

	test("waits out HTTP 429 using retry_after and retries", async () => {
		const { calls, deps, sleeps } = fakeDiscord(history.slice(0, 5), {
			rateLimitOnce: true,
		});
		expect(await fetchDiscordChannelHistory("42", deps)).toHaveLength(5);
		expect(sleeps).toEqual([1600]);
		expect(calls).toHaveLength(2);
	});

	test("throws on other errors", async () => {
		const deps: DiscordFetchDeps = {
			token: "x",
			sleep: () => Promise.resolve(),
			fetch: () => Promise.resolve(new Response("no", { status: 403 })),
		};
		await expect(fetchDiscordChannelHistory("42", deps)).rejects.toThrow(
			"Discord API error 403"
		);
	});

	test("reads the channel name once and maps messages", async () => {
		const { calls, deps } = fakeDiscord([
			{
				...message(5, "look"),
				embeds: [
					{
						url: "https://github.com/a/b",
						title: "a/b",
						description: "A repo",
						provider: { name: "GitHub" },
					},
				],
			},
		]);
		const messages = await fetchDiscordMessages(["42"], deps);
		expect(calls.filter((url) => url.endsWith("/channels/42"))).toHaveLength(1);
		expect(messages[0]).toMatchObject({
			kind: "discord",
			id: "5",
			channelId: "42",
			channelName: "tools",
			embeds: [{ siteName: "GitHub", title: "a/b" }],
		});
	});

	test("parses the channel list", () => {
		expect(parseChannelIds(" 1, 2 ,,3")).toEqual(["1", "2", "3"]);
		expect(parseChannelIds(undefined)).toEqual([]);
	});
});

describe("Telegram relay", () => {
	test("accepts the grouped answer and a flat array", () => {
		const grouped = {
			range: { days: 90 },
			counts: { total: 2 },
			news: [
				{
					channel: "news",
					message_id: 2,
					posted_at: "2026-11-01T00:00:00Z",
					text: "x",
				},
			],
			vault: [
				{
					channel: "vault",
					message_id: 3,
					posted_at: "2026-11-02T00:00:00Z",
					text: "y",
				},
			],
		};
		expect(parseRelayResponse(grouped).map((post) => post.message_id)).toEqual([
			2, 3,
		]);
		expect(parseRelayResponse(grouped.news)).toHaveLength(1);
		expect(parseRelayResponse(null)).toEqual([]);
	});

	test("maps posts and drops malformed ones", () => {
		const sources = relayPostsToSources([
			{
				channel: "vault",
				message_id: 7,
				posted_at: "2026-11-25T11:09:56.000Z",
				text: "https://punphp.com",
				urls: ["https://punphp.com"],
			},
			{ channel: "vault" } as never,
		]);
		expect(sources).toHaveLength(1);
		expect(sources[0]).toMatchObject({
			kind: "telegram",
			id: "7",
			channelName: "vault",
			extraUrls: ["https://punphp.com"],
		});
	});
});

describe("Telegram export", () => {
	const exported = {
		name: "Update Night News",
		type: "public_channel",
		messages: [
			{ id: 1, type: "service", date: "2026-01-13T03:28:01" },
			{
				id: 8,
				type: "message",
				date: "2026-01-23T15:56:37",
				date_unixtime: "1769183797",
				from: "Update Night News",
				text: "plain words only",
				text_entities: [{ type: "plain", text: "plain words only" }],
			},
			{
				id: 9,
				type: "message",
				date: "2026-01-23T16:16:19",
				date_unixtime: "1769184979",
				from: "Update Night News",
				text: "todos are now tasks https://x.com/trq212/status/1",
				text_entities: [
					{ type: "link", text: "https://x.com/trq212/status/1" },
					{ type: "text_link", text: "docs", href: "https://docs.example.com" },
				],
				link_preview: {
					url: "https://x.com/trq212/status/1",
					title: "Thariq on X",
					description: "Tasks in Claude Code",
					site: "X",
				},
			},
		],
	};

	test("reads entities, text links and the link preview", () => {
		const messages = parseTelegramExport(exported);
		expect(messages).toHaveLength(2);
		const withLinks = messages[1];
		expect(withLinks?.channelName).toBe("Update Night News");
		expect(withLinks?.date.toISOString()).toBe("2026-01-23T16:16:19.000Z");
		expect(withLinks?.extraUrls).toEqual([
			"https://x.com/trq212/status/1",
			"https://docs.example.com",
			"https://x.com/trq212/status/1",
		]);
		const shares = collectShares(messages);
		expect(shares.map((share) => share.url)).toEqual([
			"https://x.com/trq212/status/1",
			"https://docs.example.com",
		]);
		expect(shares[0]?.payload.embeds).toEqual([
			{
				title: "Thariq on X",
				description: "Tasks in Claude Code",
				siteName: "X",
				url: "https://x.com/trq212/status/1",
			},
		]);
	});

	test("the channel flag overrides the export name", () => {
		expect(parseTelegramExport(exported, "news")[0]?.channelName).toBe("news");
	});

	test("relay posts and export messages land on one canonical URL", () => {
		const relay = relayPostsToSources([
			{
				channel: "news",
				message_id: 900,
				posted_at: "2026-03-01T00:00:00Z",
				text: "https://www.Example.com/post/?utm_source=tg",
			},
		]);
		const fromExport = parseTelegramExport({
			name: "news",
			messages: [
				{
					id: 12,
					type: "message",
					date_unixtime: String(Date.UTC(2026, 0, 2) / 1000),
					text: "https://example.com/post",
				},
			],
		});
		const shares = collectShares([...relay, ...fromExport]);
		expect(shares).toHaveLength(1);
		expect(shares[0]?.url).toBe("https://example.com/post");
		expect(shares[0]?.sourceDate.toISOString()).toBe(
			"2026-01-02T00:00:00.000Z"
		);
		expect(shares[0]?.payload.messageId).toBe("12");
		expect(shares[0]?.payload.shares).toBe(2);
	});
});

describe("collectShares and mergePayload", () => {
	const base: Omit<SourceMessage, "id" | "date" | "text"> = {
		kind: "discord",
		channelId: "1",
		channelName: "tools",
		embeds: [],
	};

	test("keeps the earliest share as context and counts shares", () => {
		const shares = collectShares([
			{
				...base,
				id: "b",
				date: new Date("2025-02-01"),
				text: "again https://ex.com",
			},
			{
				...base,
				id: "a",
				date: new Date("2025-01-01"),
				text: "first https://ex.com/ and a gif https://tenor.com/x",
			},
		]);
		expect(shares).toHaveLength(1);
		expect(shares[0]?.payload).toMatchObject({
			messageId: "a",
			messageIds: ["a", "b"],
			shares: 2,
			channelName: "tools",
		});
	});

	test("merging the same share twice is a no-op", () => {
		const [share] = collectShares([
			{
				...base,
				id: "a",
				date: new Date("2025-01-01"),
				text: "https://ex.com",
			},
		]);
		if (!share) {
			throw new Error("expected a share");
		}
		const first = mergePayload(undefined, undefined, share);
		const second = mergePayload(first.payload, first.sourceDate, share);
		expect(second).toEqual(first);
	});

	test("an earlier incoming share takes over the context", () => {
		const [late] = collectShares([
			{
				...base,
				id: "late",
				date: new Date("2025-05-01"),
				text: "https://ex.com",
			},
		]);
		const [early] = collectShares([
			{
				...base,
				id: "early",
				date: new Date("2025-01-01"),
				text: "https://ex.com",
			},
		]);
		if (!(late && early)) {
			throw new Error("expected shares");
		}
		const merged = mergePayload(late.payload, late.sourceDate, early);
		expect(merged.sourceDate.toISOString()).toBe("2025-01-01T00:00:00.000Z");
		expect(merged.payload.messageId).toBe("early");
		expect(merged.payload.shares).toBe(2);
	});

	test("fills a legacy row that has no payload", () => {
		const [share] = collectShares([
			{
				...base,
				id: "a",
				date: new Date("2025-03-01"),
				text: "https://ex.com",
			},
		]);
		if (!share) {
			throw new Error("expected a share");
		}
		const merged = mergePayload(undefined, new Date("2025-01-01"), share);
		expect(merged.payload.messageId).toBe("a");
		expect(merged.sourceDate.toISOString()).toBe("2025-01-01T00:00:00.000Z");
	});
});
