import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import {
	ENTRY_ID,
	NEWS_ID,
	threadStore,
} from "../../test-fixtures/thread-store.ts";
import type { AppEnv } from "../types.ts";

// Replies are posts: a reply to a post, to a reply, or to a news story or a
// tool, its thread page, its counts and its delete, followed through an
// in-memory store.

const store = threadStore();
const { posts } = store;

mock.module("@updatenight/db", () => store.database);

const { community } = await import("./community.ts");
const { hidePost, showPost } = await import("../lib/post-visibility.ts");
const { countsKeeper, keptCounts } = await import(
	"../lib/live-counts-cache.ts"
);

type Viewer = AppEnv["Variables"]["user"];
const session = { viewer: null as Viewer };
const app = appWithViewer("/community", community, () => session.viewer);

const ADA = { id: "user-1", email: "ada@example.test", name: "Ada" } as Viewer;
const BEN = { id: "user-2", email: "ben@example.test", name: "Ben" } as Viewer;

async function send(method: string, path: string, body?: unknown) {
	const response = await app.request(`/community${path}`, {
		method,
		...(body === undefined
			? {}
			: {
					body: JSON.stringify(body),
					headers: { "Content-Type": "application/json" },
				}),
	});
	const text = await response.text();
	return { body: text ? JSON.parse(text) : null, status: response.status };
}

async function post(body: Record<string, unknown>): Promise<string> {
	const answer = await send("POST", "/feed", body);
	expect(answer.status).toBe(201);
	return answer.body.id;
}

function stored(id: string) {
	return posts.rows.find((row) => row._id === id);
}

beforeEach(() => {
	store.reset();
	session.viewer = ADA;
});

describe("a reply to a post", () => {
	it("is a post of type reply in the post's thread, and counts on its parent", async () => {
		const root = await post({ body: "Shipped v1", type: "launch" });
		session.viewer = BEN;
		const first = await send("POST", "/feed", {
			body: "Congrats",
			replyToId: root,
			type: "launch",
		});
		expect(first.status).toBe(201);
		expect(first.body.post).toMatchObject({
			author: { handle: "ben", name: "Ben" },
			body: "Congrats",
			replyCount: 0,
			replyToId: root,
			rootId: root,
			target: null,
			type: "reply",
		});
		session.viewer = ADA;
		const answer = await post({ body: "Thanks", replyToId: first.body.id });

		// A count holds every reply under its post, at any depth.
		expect(stored(root)?.replyCount).toBe(2);
		expect(stored(first.body.id)?.replyCount).toBe(1);
		expect(stored(answer)).toMatchObject({
			replyToId: first.body.id,
			rootId: root,
			type: "reply",
		});
	});

	it("stays out of the feed, which lists only posts that start threads", async () => {
		const root = await post({ body: "Shipped v1", type: "launch" });
		await post({ body: "Nice", replyToId: root });
		const feed = await send("GET", "/feed");
		expect(feed.body.total).toBe(1);
		expect(feed.body.items.map((item: { id: string }) => item.id)).toEqual([
			root,
		]);
		expect(feed.body.items[0].replyCount).toBe(1);
	});

	it("refuses a missing parent, a post and an item at once, and no profile", async () => {
		const missing = await send("POST", "/feed", {
			body: "Hi",
			replyToId: "bb0000000000000000000009",
		});
		expect(missing.status).toBe(404);
		const both = await send("POST", "/feed", {
			body: "Hi",
			replyToId: "bb0000000000000000000009",
			target: { itemId: NEWS_ID, itemType: "news" },
		});
		expect(both.status).toBe(400);
		session.viewer = {
			id: "user-9",
			email: "x@example.test",
			name: "X",
		} as Viewer;
		const root = posts.rows.length;
		const noProfile = await send("POST", "/feed", {
			body: "Hi",
			target: { itemId: NEWS_ID, itemType: "news" },
		});
		expect(noProfile.status).toBe(409);
		expect(posts.rows.length).toBe(root);
	});
});

describe("a post of a person with a private profile", () => {
	it("answers alike on its page, its replies, a like and a new reply", async () => {
		const root = await post({ body: "Shipped v1" });
		const first = await post({ body: "More soon", replyToId: root });
		Object.assign(stored(root) as Doc, { ownerPublic: false });

		const own = await send("GET", `/posts/${root}/replies`);
		expect(own.body.items).toHaveLength(1);
		expect((await send("POST", `/feed/${root}/like`)).status).toBe(200);

		for (const viewer of [BEN, null]) {
			session.viewer = viewer;
			for (const path of ["", "/replies", "/answers"]) {
				expect((await send("GET", `/posts/${root}${path}`)).status).toBe(404);
			}
		}
		session.viewer = BEN;
		expect((await send("POST", `/feed/${root}/like`)).status).toBe(404);
		const reply = await send("POST", "/feed", { body: "Hi", replyToId: root });
		expect(reply.status).toBe(404);
		expect(stored(root)).toMatchObject({ likedBy: [ADA?.id], replyCount: 1 });
		// A reply stays open where its thread is.
		expect((await send("POST", `/feed/${first}/like`)).status).toBe(200);
	});
});

describe("a reply to a news story or a tool", () => {
	it("hangs from the item, counts on it and lists under it", async () => {
		const first = await post({
			body: "Big news",
			target: { itemId: NEWS_ID, itemType: "news" },
		});
		session.viewer = BEN;
		const answer = await post({ body: "Agreed", replyToId: first });
		expect(stored(first)).toMatchObject({
			replyToId: null,
			rootId: null,
			target: { itemId: NEWS_ID, itemType: "news" },
		});
		// An answer in an item's thread keeps the item, not a post, as its root.
		expect(stored(answer)).toMatchObject({
			replyToId: first,
			rootId: null,
			target: { itemId: NEWS_ID, itemType: "news" },
		});

		const counts = await send(
			"GET",
			`/items/reactions?ids=news:${NEWS_ID},entry:${ENTRY_ID}`
		);
		expect(counts.body.items).toEqual({
			[`news:${NEWS_ID}`]: { likeCount: 0, liked: false, replyCount: 2 },
		});

		const thread = await send("GET", `/items/news/${NEWS_ID}/replies`);
		expect(thread.status).toBe(200);
		expect(thread.body.item).toMatchObject({
			path: `/news/${NEWS_ID}`,
			source: "Example News",
			target: { itemId: NEWS_ID, itemType: "news" },
			title: "A model shipped",
		});
		expect(thread.body.replies.total).toBe(1);
		expect(thread.body.replyCount).toBe(2);
		expect(thread.body.replies.items[0]).toMatchObject({
			moreReplies: 0,
			post: { id: first, replyCount: 1 },
			preview: [{ id: answer, body: "Agreed" }],
		});
	});

	it("counts no answer under a hidden reply, but those under a deleted one", async () => {
		const target = { itemId: NEWS_ID, itemType: "news" };
		const hidden = await post({ body: "Spam", target });
		const deleted = await post({ body: "Oops", target });
		session.viewer = BEN;
		await post({ body: "Under spam", replyToId: hidden });
		await post({ body: "Under oops", replyToId: deleted });
		const counted = async () => {
			const thread = await send("GET", `/items/news/${NEWS_ID}/replies`);
			const rows = await send("GET", `/items/reactions?ids=news:${NEWS_ID}`);
			const row = rows.body.items[`news:${NEWS_ID}`];
			expect(row?.replyCount ?? 0).toBe(thread.body.replyCount);
			return thread.body.replyCount;
		};
		expect(await counted()).toBe(4);
		Object.assign(stored(hidden) ?? {}, { status: "hidden" });
		expect(await counted()).toBe(2);
		Object.assign(stored(deleted) ?? {}, { deletedAt: new Date() });
		expect(await counted()).toBe(1);
	});

	it("drops the kept count when a reply is hidden, shown, answered or deleted", async () => {
		const key = `news:${NEWS_ID}`;
		const target = { itemId: NEWS_ID, itemType: "news" };
		const reply = await post({ body: "Spam", target });
		for (const change of [
			() => post({ body: "An answer", replyToId: reply }),
			() => hidePost(reply),
			() => showPost(reply),
			() => send("DELETE", `/posts/${reply}`),
		]) {
			countsKeeper()([[key, { likeCount: 0, replyCount: 9 }]]);
			await change();
			expect(keptCounts(key)).toBeUndefined();
		}
	});

	it("names the entry's page and refuses an item that is not published", async () => {
		await post({
			body: "Love it",
			target: { itemId: ENTRY_ID, itemType: "entry" },
		});
		const thread = await send("GET", `/items/entry/${ENTRY_ID}/replies`);
		expect(thread.body.item).toMatchObject({
			kind: "tool",
			path: "/tools/bun",
		});
		const missing = await send("POST", "/feed", {
			body: "Hi",
			target: { itemId: "aa0000000000000000000099", itemType: "entry" },
		});
		expect(missing.status).toBe(404);
		const page = await send(
			"GET",
			"/items/entry/aa0000000000000000000099/replies"
		);
		expect(page.status).toBe(404);
	});
});

describe("a post's page", () => {
	it("has the chain above the post, the post and its replies with previews", async () => {
		const root = await post({ body: "Root", type: "discussion" });
		const first = await post({ body: "First", replyToId: root });
		const answers: string[] = [];
		for (const body of ["A1", "A2", "A3"]) {
			answers.push(await post({ body, replyToId: first }));
		}
		const second = await post({ body: "Second", replyToId: root });

		const page = await send("GET", `/posts/${root}`);
		expect(page.status).toBe(200);
		expect(page.body.ancestors).toEqual([]);
		expect(page.body.item).toBeNull();
		expect(page.body.post).toMatchObject({ id: root, replyCount: 5 });
		expect(page.body.replies.total).toBe(2);
		const [one, two] = page.body.replies.items;
		expect(one.post.id).toBe(first);
		expect(one.preview.map((p: { body: string }) => p.body)).toEqual([
			"A1",
			"A2",
		]);
		expect(one.moreReplies).toBe(1);
		expect(two).toMatchObject({
			moreReplies: 0,
			post: { id: second },
			preview: [],
		});

		const deep = await send("GET", `/posts/${answers[2]}`);
		expect(deep.body.ancestors.map((p: { id: string }) => p.id)).toEqual([
			root,
			first,
		]);
		expect(deep.body.post).toMatchObject({ body: "A3", type: "reply" });

		const more = await send("GET", `/posts/${first}/replies?limit=2&page=2`);
		expect(
			more.body.items.map((r: { post: { body: string } }) => r.post.body)
		).toEqual(["A3"]);
		expect(JSON.stringify(page.body)).not.toContain("user-1");
	});

	it("is 404 for a missing or hidden post, and shows a hidden parent as unavailable", async () => {
		const root = await post({ body: "Root" });
		const reply = await post({ body: "Reply", replyToId: root });
		expect((await send("GET", "/posts/bb0000000000000000000009")).status).toBe(
			404
		);
		expect((await send("GET", "/posts/not-an-id")).status).toBe(404);
		const row = stored(root);
		if (row) {
			row.status = "hidden";
		}
		expect((await send("GET", `/posts/${root}`)).status).toBe(404);
		const page = await send("GET", `/posts/${reply}`);
		expect(page.body.ancestors).toEqual([
			expect.objectContaining({ gone: "unavailable", id: root }),
		]);
	});

	it("lets anyone like a reply", async () => {
		const root = await post({ body: "Root" });
		const reply = await post({ body: "Reply", replyToId: root });
		session.viewer = BEN;
		const like = await send("POST", `/feed/${reply}/like`);
		expect(like.body).toEqual({ liked: true, likeCount: 1 });
		const page = await send("GET", `/posts/${root}`);
		expect(page.body.replies.items[0].post).toMatchObject({
			liked: true,
			likeCount: 1,
		});
	});
});

describe("the order of a thread", () => {
	it("lists direct replies Top first by default, or newest first", async () => {
		const root = await post({ body: "Root" });
		const old = await post({ body: "Old", replyToId: root });
		const liked = await post({ body: "Liked", replyToId: root });
		const fresh = await post({ body: "Fresh", replyToId: root });
		session.viewer = BEN;
		await send("POST", `/feed/${liked}/like`);

		const ids = (body: { replies: { items: { post: { id: string } }[] } }) =>
			body.replies.items.map((item) => item.post.id);
		const top = await send("GET", `/posts/${root}`);
		expect(top.body.replies.sort).toBe("top");
		expect(ids(top.body)).toEqual([liked, old, fresh]);
		const newest = await send("GET", `/posts/${root}?sort=newest`);
		expect(newest.body.replies.sort).toBe("newest");
		expect(ids(newest.body)).toEqual([fresh, liked, old]);
		const odd = await send("GET", `/posts/${root}?sort=loud`);
		expect(ids(odd.body)).toEqual([liked, old, fresh]);
	});

	it("groups answers at any depth under their reply, oldest first, and opens the rest in place", async () => {
		const root = await post({ body: "Root" });
		const first = await post({ body: "First", replyToId: root });
		session.viewer = BEN;
		const a1 = await post({ body: "A1", replyToId: first });
		session.viewer = ADA;
		const a2 = await post({ body: "A2", replyToId: a1 });
		const a3 = await post({ body: "A3", replyToId: a2 });
		const a4 = await post({ body: "A4", replyToId: first });

		const page = await send("GET", `/posts/${root}`);
		const [group] = page.body.replies.items;
		expect(group.preview.map((p: { id: string }) => p.id)).toEqual([a1, a2]);
		expect(group.preview[1].replyToId).toBe(a1);
		expect(group.moreReplies).toBe(2);

		const rest = await send("GET", `/posts/${first}/answers?offset=2&limit=10`);
		expect(rest.status).toBe(200);
		expect(rest.body.total).toBe(4);
		expect(rest.body.items.map((p: { id: string }) => p.id)).toEqual([a3, a4]);
		expect(
			(await send("GET", "/posts/bb0000000000000000000009/answers")).status
		).toBe(404);
	});

	it("gives each feed row its top reply, and none without replies", async () => {
		const quiet = await post({ body: "Quiet" });
		const busy = await post({ body: "Busy" });
		await post({ body: "Plain", replyToId: busy });
		const liked = await post({ body: "Loved", replyToId: busy });
		session.viewer = BEN;
		await send("POST", `/feed/${liked}/like`);

		const feed = await send("GET", "/feed");
		const row = (id: string) =>
			feed.body.items.find((item: { id: string }) => item.id === id);
		expect(row(quiet).topReply).toBeNull();
		expect(row(busy).topReply).toMatchObject({ body: "Loved", id: liked });
	});
});

describe("deleting a post", () => {
	it("takes a deep reply off every count above it", async () => {
		const root = await post({ body: "Root" });
		const first = await post({ body: "First", replyToId: root });
		const deep = await post({ body: "Deep", replyToId: first });
		expect(stored(root)?.replyCount).toBe(2);
		await send("DELETE", `/posts/${deep}`);
		expect(stored(root)?.replyCount).toBe(1);
		expect(stored(first)?.replyCount).toBe(0);
	});

	it("removes a reply without answers and takes it off its parent's count", async () => {
		const root = await post({ body: "Root" });
		const reply = await post({ body: "Oops", replyToId: root });
		session.viewer = BEN;
		expect((await send("DELETE", `/posts/${reply}`)).status).toBe(404);
		session.viewer = ADA;
		expect((await send("DELETE", `/posts/${reply}`)).body).toEqual({
			deleted: true,
		});
		expect(stored(reply)).toBeUndefined();
		expect(stored(root)?.replyCount).toBe(0);
	});

	it("takes a reply off the counts once when it is deleted twice at the same moment", async () => {
		const root = await post({ body: "Root" });
		await post({ body: "Stays", replyToId: root });
		const reply = await post({ body: "Oops", replyToId: root });
		const remove = () => send("DELETE", `/posts/${reply}`);
		const answers = await Promise.all([remove(), remove()]);
		expect(answers.map(({ status }) => status).sort()).toEqual([200, 404]);
		expect(stored(root)?.replyCount).toBe(1);
	});

	it("takes back a reply whose parent is deleted while it is written", async () => {
		const root = await post({ body: "Root" });
		const first = await post({ body: "First", replyToId: root });
		const create = posts.create;
		posts.create = async (doc: Doc) => {
			posts.create = create;
			const row = await create(doc);
			await send("DELETE", `/posts/${first}`);
			return row;
		};
		const late = { body: "Late", replyToId: first };
		expect((await send("POST", "/feed", late)).status).toBe(404);
		expect(posts.rows.map((row) => row._id)).toEqual([root]);
		expect(stored(root)?.replyCount).toBe(0);
	});

	it("keeps a post with replies as a deleted mark, removed with its last reply", async () => {
		const root = await post({ body: "Root" });
		session.viewer = BEN;
		const reply = await post({ body: "Answer", replyToId: root });
		session.viewer = ADA;
		await send("DELETE", `/posts/${root}`);

		const page = await send("GET", `/posts/${root}`);
		expect(page.status).toBe(200);
		expect(page.body.post).toMatchObject({
			author: { handle: "", name: "" },
			body: "",
			gone: "deleted",
			likeCount: 0,
		});
		expect(page.body.replies.items[0].post.id).toBe(reply);
		expect((await send("GET", "/feed")).body.total).toBe(0);

		session.viewer = BEN;
		await send("DELETE", `/posts/${reply}`);
		expect(stored(root)).toBeUndefined();
		expect((await send("GET", `/posts/${root}`)).status).toBe(404);
	});

	it("shows a deleted mark only while a reply under it shows, and clears it", async () => {
		const root = await post({ body: "Root" });
		const mark = await post({ body: "Oops", replyToId: root });
		session.viewer = BEN;
		const reply = await post({ body: "Answer", replyToId: mark });
		session.viewer = ADA;
		await send("DELETE", `/posts/${mark}`);
		const seen = async () => {
			const { replies } = (await send("GET", `/posts/${root}`)).body;
			const page = await send("GET", `/posts/${mark}`);
			return [replies.total, replies.items.length, page.status];
		};
		expect(await seen()).toEqual([1, 1, 200]);
		await hidePost(reply);
		expect(await seen()).toEqual([0, 0, 404]);
		await showPost(reply);
		expect(await seen()).toEqual([1, 1, 200]);

		// The author deletes the reply while it is hidden: nothing is left.
		await hidePost(reply);
		session.viewer = BEN;
		await send("DELETE", `/posts/${reply}`);
		expect(posts.rows.map((row) => row._id)).toEqual([root]);
		expect(stored(root)?.replyCount).toBe(0);
	});
});
