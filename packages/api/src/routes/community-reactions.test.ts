import { beforeEach, describe, expect, it, mock } from "bun:test";
import { MAX_REACTIONS_EACH, MAX_REACTIONS_ON_POST } from "@updatenight/types";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";
import { NEWS_ID, threadStore } from "../../test-fixtures/thread-store.ts";
import type { AppEnv } from "../types.ts";

// Emoji reactions on posts, articles and replies, and the switch of their
// author, followed through an in-memory store.

const store = threadStore();
const { posts } = store;
const blocks = memoryModel([]);
const drafts = memoryModel([]);
const users = memoryModel([]);

mock.module("@updatenight/db", () => ({
	...store.database,
	ArticleDraft: drafts,
	User: users,
	UserBlock: blocks,
}));

const { community } = await import("./community.ts");
const { clearLiveCountsCache } = await import("../lib/live-counts-cache.ts");

type Viewer = AppEnv["Variables"]["user"];
const ADA = { id: "user-1", email: "ada@example.test", name: "Ada" } as Viewer;
const BEN = { id: "user-2", email: "ben@example.test", name: "Ben" } as Viewer;
const session = { viewer: ADA as Viewer };
const app = appWithViewer("/community", community, () => session.viewer);

async function send(method: string, path: string, body?: unknown) {
	const response = await app.request(
		`/community${path}`,
		jsonInit(method, body)
	);
	const text = await response.text();
	return { body: text ? JSON.parse(text) : null, status: response.status };
}

async function post(body: Record<string, unknown>): Promise<string> {
	const answer = await send("POST", "/feed", body);
	expect(answer.status).toBe(201);
	return answer.body.id;
}

const react = (id: string, emoji: string, on = true) =>
	send("POST", `/feed/${id}/reactions`, { emoji, on });
const allow = (id: string, value: boolean) =>
	send("PUT", `/posts/${id}/allow-reactions`, { allow: value });
const inFeed = async (id: string) =>
	(await send("GET", "/feed")).body.items.find(
		(item: { id: string }) => item.id === id
	);
const liveCounts = async (id: string) =>
	(await send("GET", `/live-counts?ids=post:${id}`)).body.items[`post:${id}`];
const stored = (id: string) => posts.rows.find((row) => row._id === id);

const openPost = () =>
	post({ allowReactions: true, body: "Shipped v1", type: "launch" });

beforeEach(() => {
	clearLiveCountsCache();
	store.reset();
	for (const model of [blocks, drafts, users]) {
		model.rows.length = 0;
	}
	users.rows.push(
		{ _id: "user-1", name: "Ada" },
		{ _id: "user-2", name: "Ben" }
	);
	session.viewer = ADA;
});

describe("a reaction to a post", () => {
	it("is added, counted apart from the hearts, and taken back", async () => {
		const id = await openPost();
		await react(id, "🔥");
		session.viewer = BEN;
		expect((await react(id, "🔥")).body).toEqual({
			reactions: [{ count: 2, emoji: "🔥", mine: true }],
		});
		expect((await react(id, "👍")).body.reactions).toEqual([
			{ count: 2, emoji: "🔥", mine: true },
			{ count: 1, emoji: "👍", mine: true },
		]);
		expect(await inFeed(id)).toMatchObject({ liked: false, likeCount: 0 });

		expect((await react(id, "🔥", false)).body.reactions).toEqual([
			{ count: 1, emoji: "🔥", mine: false },
			{ count: 1, emoji: "👍", mine: true },
		]);
	});

	it("changes nothing when it is sent twice", async () => {
		const id = await openPost();
		await react(id, "🔥");
		expect((await react(id, "🔥")).body.reactions).toEqual([
			{ count: 1, emoji: "🔥", mine: true },
		]);
		await react(id, "🔥", false);
		expect((await react(id, "🔥", false)).body.reactions).toEqual([]);
	});

	it("is one real emoji, and never the heart of the like", async () => {
		const id = await openPost();
		for (const emoji of ["", "a", "1", "🔥🔥", "<b>", "❤️", "👍 "]) {
			expect((await react(id, emoji)).status).toBe(400);
		}
		for (const emoji of ["👍🏽", "👨‍👩‍👧‍👦", "🇵🇱", "1️⃣"]) {
			expect((await react(id, emoji)).status).toBe(200);
		}
	});

	it("needs an account and a post the person may open", async () => {
		const id = await openPost();
		expect((await react("bb0000000000000000000009", "🔥")).status).toBe(404);
		expect((await react("nothing", "🔥")).status).toBe(404);
		session.viewer = null;
		expect((await react(id, "🔥")).status).toBe(401);
		session.viewer = BEN;
		Object.assign(stored(id) ?? {}, { ownerPublic: false });
		expect((await react(id, "🔥")).status).toBe(404);
	});

	it("is refused between people who blocked each other", async () => {
		const id = await openPost();
		blocks.rows.push({ _id: "1", blockedId: "user-2", blockerId: "user-1" });
		session.viewer = BEN;
		expect((await react(id, "🔥")).status).toBe(403);
		expect(stored(id)?.reactions ?? []).toEqual([]);
	});

	it("stops at a few for each person and at a full post", async () => {
		const id = await openPost();
		const many = ["👍", "🔥", "😂", "😮", "👏", "🎉"];
		const answers: number[] = [];
		for (const emoji of many) {
			answers.push((await react(id, emoji)).status);
		}
		expect(answers.filter((status) => status === 200)).toHaveLength(
			MAX_REACTIONS_EACH
		);
		expect(answers.at(-1)).toBe(409);

		const row = stored(id);
		const start = "🍇".codePointAt(0) ?? 0;
		Object.assign(row ?? {}, {
			reactions: Array.from({ length: MAX_REACTIONS_ON_POST }, (_, index) => ({
				at: new Date(),
				by: `someone-${index}`,
				emoji: String.fromCodePoint(start + index),
			})),
		});
		session.viewer = BEN;
		expect((await react(id, "🔥")).status).toBe(409);
		expect((await react(id, "🍇")).status).toBe(200);
	});
});

describe("the author's switch", () => {
	it("is off for a post unless the author turns it on", async () => {
		const id = await post({ body: "Hello", type: "discussion" });
		expect(await inFeed(id)).not.toHaveProperty("reactions");
		expect((await react(id, "🔥")).status).toBe(403);
		expect((await send("GET", `/posts/${id}/reactions`)).status).toBe(404);

		expect((await allow(id, true)).body).toEqual({
			allow: true,
			reactions: [],
		});
		expect((await inFeed(id)).reactions).toEqual([]);
		expect((await react(id, "🔥")).status).toBe(200);
	});

	it("hides the reactions and brings them back", async () => {
		const id = await openPost();
		await react(id, "🔥");
		expect((await allow(id, false)).body).toEqual({ allow: false });
		expect(await inFeed(id)).not.toHaveProperty("reactions");
		const reactions = [{ count: 1, emoji: "🔥", mine: true }];
		expect((await allow(id, true)).body).toEqual({ allow: true, reactions });
		expect((await inFeed(id)).reactions).toEqual(reactions);
	});

	it("is on for an article that does not say", async () => {
		const id = await post({ body: "Long read", type: "discussion" });
		Object.assign(stored(id) ?? {}, {
			allowReactions: undefined,
			article: { minutes: 1, title: "Long read" },
		});
		expect((await react(id, "🔥")).status).toBe(200);
	});

	it("is only for the author, and not on a reply", async () => {
		const id = await openPost();
		const reply = await post({ body: "First", replyToId: id });
		expect((await allow(reply, true)).status).toBe(404);
		session.viewer = BEN;
		expect((await allow(id, false)).status).toBe(404);
		expect(stored(id)?.allowReactions).toBe(true);
		session.viewer = null;
		expect((await allow(id, false)).status).toBe(401);
	});
});

describe("a reaction to a reply", () => {
	it("follows the switch of the post that starts the thread", async () => {
		const id = await openPost();
		session.viewer = BEN;
		const reply = await post({ body: "Congrats", replyToId: id });
		const deeper = await post({ body: "Again", replyToId: reply });
		expect((await react(deeper, "👏")).status).toBe(200);
		const thread = await send("GET", `/posts/${id}`);
		expect(JSON.stringify(thread.body)).toContain('"emoji":"👏"');

		session.viewer = ADA;
		await allow(id, false);
		expect((await react(reply, "👏")).status).toBe(403);
		const off = await send("GET", `/posts/${id}`);
		expect(JSON.stringify(off.body)).not.toContain('"reactions"');
	});

	it("is not there under a news story, which has no author", async () => {
		const reply = await post({
			body: "Big news",
			target: { itemId: NEWS_ID, itemType: "news" },
		});
		expect((await react(reply, "🔥")).status).toBe(403);
	});
});

describe("the live counts of a post", () => {
	it("have its reactions at once, and say nothing about who", async () => {
		const id = await openPost();
		expect((await liveCounts(id)).reactions).toEqual([]);
		await react(id, "🔥");
		session.viewer = BEN;
		await react(id, "👍");
		expect((await liveCounts(id)).reactions).toEqual([
			{ count: 1, emoji: "🔥" },
			{ count: 1, emoji: "👍" },
		]);
		await react(id, "👍", false);
		expect((await liveCounts(id)).reactions).toEqual([
			{ count: 1, emoji: "🔥" },
		]);
	});

	it("leave them out while they are off, and for a private post", async () => {
		const id = await openPost();
		await react(id, "🔥");
		await allow(id, false);
		expect(await liveCounts(id)).not.toHaveProperty("reactions");
		await allow(id, true);
		expect((await liveCounts(id)).reactions).toHaveLength(1);

		clearLiveCountsCache();
		Object.assign(stored(id) ?? {}, { ownerPublic: false });
		expect(await liveCounts(id)).not.toHaveProperty("reactions");
	});

	it("follow the thread for a reply", async () => {
		const id = await openPost();
		const reply = await post({ body: "Congrats", replyToId: id });
		await react(reply, "👏");
		expect((await liveCounts(reply)).reactions).toEqual([
			{ count: 1, emoji: "👏" },
		]);
	});
});

describe("who reacted", () => {
	it("names people with a public page and counts the others", async () => {
		const id = await openPost();
		await react(id, "🔥");
		session.viewer = BEN;
		await react(id, "🔥");
		const hidden = store.database.BuilderProfile.rows.find(
			({ userId }) => userId === "user-1"
		);
		Object.assign(hidden ?? {}, { isPublic: false });

		session.viewer = null;
		const { body, status } = await send("GET", `/posts/${id}/reactions`);
		expect(status).toBe(200);
		expect(body.reactions).toHaveLength(1);
		expect(body.reactions[0]).toMatchObject({
			count: 2,
			emoji: "🔥",
			others: 1,
			people: [{ handle: "ben" }],
		});
		expect(JSON.stringify(body)).not.toContain("user-");
	});
});

describe("a deleted post", () => {
	it("keeps no reactions", async () => {
		const id = await openPost();
		await post({ body: "First", replyToId: id });
		await react(id, "🔥");
		await send("DELETE", `/posts/${id}`);
		expect(stored(id)?.reactions).toBeUndefined();
	});
});
