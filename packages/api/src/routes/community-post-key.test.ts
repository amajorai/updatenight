import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { withLoggedErrors } from "../../test-fixtures/logged-errors.ts";
import { memoryId, memoryModel } from "../../test-fixtures/memory-model.ts";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// One sending makes one post: the browser sends the same key again when the
// answer to the first try was lost. Followed through an in-memory store that
// holds the unique index on the author and the key.

const budgets = fakeBudgetDatabase();
const drafts = memoryModel([], { photos: [] });
const posts = memoryModel([], {
	deletedAt: null,
	likedBy: [],
	ownerPublic: true,
	replyCount: 0,
	replyToId: null,
	rootId: null,
	status: "published",
	tags: [],
	target: null,
});
const profiles = memoryModel([]);
const uploads = memoryModel([], { postId: null, removedAt: null });
const store = { createFails: false };

function createPost(doc: Doc) {
	if (store.createFails) {
		return Promise.reject(new Error("the store is away"));
	}
	const taken = posts.rows.some(
		(row) =>
			doc.postKey !== undefined &&
			row.postKey === doc.postKey &&
			row.authorId === doc.authorId
	);
	return taken
		? Promise.reject(
				Object.assign(new Error("E11000 duplicate key error"), {
					code: 11_000,
				})
			)
		: posts.create(doc);
}

mock.module("@updatenight/db", () => ({
	BuilderProfile: profiles,
	CommunityPost: { ...posts, create: createPost },
	connectMongo: budgets.connectMongo,
	PostDraft: drafts,
	PostUpload: uploads,
	ShowcaseProject: memoryModel([]),
	View: budgets.View,
}));

const { community } = await import("./community.ts");

type Viewer = AppEnv["Variables"]["user"];
const ADA = { id: "user-1", email: "ada@example.test", name: "Ada" } as Viewer;
const BEN = { id: "user-2", email: "ben@example.test", name: "Ben" } as Viewer;
const session = { viewer: ADA as Viewer };
const app = appWithViewer("/community", community, () => session.viewer);

const KEY = "00000000-0000-4000-8000-000000000001";
const OTHER_KEY = "00000000-0000-4000-8000-000000000002";
const DRAFT_KEY = "00000000-0000-4000-8000-000000000003";
const PHOTO = "aa0000000000000000000001";

async function publish(more: object = {}) {
	const response = await app.request(
		"/community/feed",
		jsonInit("POST", { body: "Shipped it.", type: "build-update", ...more })
	);
	const text = await response.text();
	// An error nobody caught answers in plain text.
	const body = text.startsWith("{") ? JSON.parse(text) : null;
	return { body, status: response.status, text };
}

const spent = () => budgets.globalCount("community-post");

beforeEach(() => {
	for (const model of [drafts, posts, profiles, uploads]) {
		model.rows.length = 0;
	}
	budgets.reset();
	store.createFails = false;
	session.viewer = ADA;
	for (const [userId, handle] of [
		["user-1", "ada"],
		["user-2", "ben"],
	]) {
		profiles.rows.push({
			_id: memoryId(),
			displayName: handle,
			handle,
			isPublic: true,
			userId,
		});
	}
	uploads.rows.push({
		_id: PHOTO,
		height: 30,
		postId: null,
		removedAt: null,
		url: "https://files.example.test/photo.jpg",
		userId: "user-1",
		width: 40,
	});
});

describe("sending a post again with the same key", () => {
	it("answers with the first post and writes nothing", async () => {
		const first = await publish({ postKey: KEY });
		const before = spent();
		const again = await publish({ postKey: KEY });

		expect(first.status).toBe(201);
		expect(again.status).toBe(200);
		expect(again.body).toEqual(first.body);
		expect(posts.rows).toHaveLength(1);
		expect(spent()).toBe(before);
	});

	it("works for a post with photos, whose photos are taken by then", async () => {
		const input = { attachments: [{ alt: "Page", id: PHOTO }], postKey: KEY };
		const first = await publish(input);
		const again = await publish(input);

		expect(first.status).toBe(201);
		expect(again.status).toBe(200);
		expect(again.body.post.attachments).toEqual(first.body.post.attachments);
		expect(posts.rows).toHaveLength(1);
	});

	it("counts a reply once", async () => {
		const root = await publish();
		const reply = { postKey: KEY, replyToId: root.body.id };
		await publish(reply);
		const again = await publish(reply);

		expect(again.status).toBe(200);
		expect(again.body.post.type).toBe("reply");
		expect(posts.rows).toHaveLength(2);
		expect(posts.rows[0]?.replyCount).toBe(1);
	});

	it("makes one post when both tries arrive at once", async () => {
		const answers = await Promise.all([
			publish({ postKey: KEY }),
			publish({ postKey: KEY }),
		]);

		expect(posts.rows).toHaveLength(1);
		expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 201]);
		expect(answers[0]?.body.id).toBe(answers[1]?.body.id);
	});

	it("still takes the draft away that the first try left", async () => {
		await publish({ postKey: KEY });
		drafts.rows.push({ _id: memoryId(), key: DRAFT_KEY, userId: "user-1" });
		const again = await publish({ draftKey: DRAFT_KEY, postKey: KEY });

		expect(again.status).toBe(200);
		expect(again.body.draftKept).toBeUndefined();
		expect(drafts.rows).toEqual([]);
	});

	it("posts when the first try was not saved", async () => {
		store.createFails = true;
		await withLoggedErrors(async () => {
			expect((await publish({ postKey: KEY })).status).toBe(500);
		});
		store.createFails = false;

		expect((await publish({ postKey: KEY })).status).toBe(201);
		expect(posts.rows).toHaveLength(1);
	});
});

describe("the key of a sending", () => {
	it("is of one author, and another key is another post", async () => {
		await publish({ postKey: KEY });
		expect((await publish({ postKey: OTHER_KEY })).status).toBe(201);
		session.viewer = BEN;
		const bens = await publish({ postKey: KEY });

		expect(bens.status).toBe(201);
		expect(bens.body.post.author.handle).toBe("ben");
		expect(posts.rows).toHaveLength(3);
	});

	it("may be left out, and then every try is a post", async () => {
		expect((await publish()).status).toBe(201);
		expect((await publish()).status).toBe(201);
		expect(posts.rows).toHaveLength(2);
		expect(posts.rows[0]).not.toHaveProperty("postKey");
	});

	it("has to be a key", async () => {
		expect((await publish({ postKey: "again" })).status).toBe(400);
		expect(posts.rows).toEqual([]);
	});

	it("is in no answer", async () => {
		const first = await publish({ postKey: KEY });
		const again = await publish({ postKey: KEY });
		const feed = await app.request("/community/feed");

		for (const text of [first.text, again.text, await feed.text()]) {
			expect(text).not.toContain(KEY);
			expect(text).not.toContain("postKey");
		}
	});
});
