import { beforeEach, describe, expect, it, mock } from "bun:test";
import { memoryId, memoryModel } from "../../../test-fixtures/memory-model.ts";

// The posts of an account that is being deleted: threads with answers of
// others keep their shape without the name, everything else goes, and no post
// of another person changes.

const posts = memoryModel([]);
const articles = memoryModel([]);
const drafts = memoryModel([]);

mock.module("@updatenight/db", () => ({
	Article: articles,
	ArticleDraft: drafts,
	CommunityPost: posts,
	connectMongo: () => Promise.resolve(),
	PostUpload: memoryModel([]),
}));
mock.module("@updatenight/env/server", () => ({ env: {} }));

const { removePosts } = await import("./posts.ts");

let minute = 0;

function post(authorId: string, more: Record<string, unknown> = {}): string {
	const _id = memoryId();
	minute += 1;
	posts.rows.push({
		_id,
		attachments: [{ key: `posts/${_id}.png` }],
		authorHandle: authorId,
		authorId,
		authorName: `Name of ${authorId}`,
		body: `Text of ${authorId}`,
		createdAt: new Date(Date.UTC(2026, 0, 1, 0, minute)),
		deletedAt: null,
		likedBy: ["bob"],
		replyCount: 0,
		replyToId: null,
		status: "published",
		tags: ["bun"],
		...more,
	});
	return _id;
}

const row = (id: string) => posts.rows.find(({ _id }) => _id === id);
const others = () =>
	structuredClone(posts.rows.filter(({ authorId }) => authorId === "bob"));

beforeEach(() => {
	for (const model of [posts, articles, drafts]) {
		model.rows.length = 0;
	}
});

describe("removing the posts of an account", () => {
	it("keeps a thread with answers of others, without name, text or pictures", async () => {
		const start = post("ada", { replyCount: 1 });
		const answer = post("bob", { replyToId: start });
		const before = others();
		await removePosts("ada");
		const mark = row(start);
		expect(mark).toMatchObject({
			authorHandle: "",
			authorId: "deleted",
			authorName: "",
			body: "",
			likedBy: [],
			replyCount: 1,
			tags: [],
		});
		expect(mark?.deletedAt).toBeInstanceOf(Date);
		expect(mark?.attachments).toBeUndefined();
		expect(JSON.stringify(mark)).not.toContain("ada");
		expect(row(answer)?.replyToId).toBe(start);
		expect(others()).toEqual(before);
	});

	it("removes posts without answers of others, also a thread with oneself", async () => {
		const start = post("ada", { replyCount: 1 });
		post("ada", { replyToId: start });
		post("ada", { status: "hidden" });
		const kept = post("bob");
		await removePosts("ada");
		expect(posts.rows.map(({ _id }) => _id)).toEqual([kept]);
	});

	it("takes an own answer off the count of another person's post", async () => {
		const start = post("bob", { replyCount: 1 });
		post("ada", { replyToId: start });
		await removePosts("ada");
		expect(posts.rows).toHaveLength(1);
		expect(row(start)).toMatchObject({
			authorId: "bob",
			body: "Text of bob",
			replyCount: 0,
		});
	});

	it("takes the name off marks left by posts deleted before", async () => {
		const deletedAt = new Date("2026-01-01T00:00:00Z");
		const own = post("ada", { body: "", deletedAt });
		const theirs = post("bob", { body: "", deletedAt });
		await removePosts("ada");
		expect(row(own)).toMatchObject({ authorId: "deleted", authorName: "" });
		expect(row(theirs)).toMatchObject({
			authorId: "bob",
			authorName: "Name of bob",
		});
	});

	it("takes the reactions of the person off the posts of others", async () => {
		const at = new Date("2026-01-01T00:00:00Z");
		const kept = { at, by: "bob", emoji: "🔥" };
		const theirs = post("bob", {
			reactionAlerts: [{ at, by: "ada" }],
			reactions: [{ at, by: "ada", emoji: "🔥" }, kept],
		});
		await removePosts("ada");
		expect(row(theirs)).toMatchObject({
			reactionAlerts: [],
			reactions: [kept],
		});
	});

	it("removes the text of an own article and leaves the others", async () => {
		const own = post("ada", { article: { title: "Mine" } });
		const theirs = post("bob", { article: { title: "Theirs" } });
		articles.rows.push(
			{ _id: own, authorId: "ada" },
			{ _id: theirs, authorId: "bob" }
		);
		await removePosts("ada");
		expect(articles.rows).toEqual([{ _id: theirs, authorId: "bob" }]);
	});

	it("can run again and changes nothing more", async () => {
		const start = post("ada", { replyCount: 1 });
		post("bob", { replyToId: start });
		await removePosts("ada");
		const once = structuredClone(posts.rows);
		await removePosts("ada");
		expect(posts.rows).toEqual(once);
	});

	it("touches nothing without a user id", async () => {
		post("ada");
		post("bob");
		const before = structuredClone(posts.rows);
		for (const id of ["", " ", undefined, null]) {
			await expect(removePosts(id as string)).rejects.toThrow();
		}
		expect(posts.rows).toEqual(before);
	});
});
