import { beforeEach, describe, expect, it, mock } from "bun:test";
import {
	fakeStorage,
	STORAGE_PUBLIC_URL,
} from "../../test-fixtures/fake-storage.ts";
import { withLoggedErrors } from "../../test-fixtures/logged-errors.ts";
import { memoryId, memoryModel } from "../../test-fixtures/memory-model.ts";
import { jpegBytes } from "../../test-fixtures/picture-bytes.ts";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// Photos of posts, from the upload to the post that shows them, and changes
// to a post by its author. Followed through an in-memory store.

const budgets = fakeBudgetDatabase();
const storage = fakeStorage();
const drafts = memoryModel([], { photos: [] });
const posts = memoryModel([], {
	deletedAt: null,
	likedBy: [],
	replyCount: 0,
	replyToId: null,
	rootId: null,
	status: "published",
	tags: [],
	target: null,
});
const profiles = memoryModel([]);
const revisions = memoryModel([]);
const uploads = memoryModel([], { postId: null, removedAt: null });
const store = { createFails: false };

mock.module("@aws-sdk/client-s3", () => storage.s3Module);
mock.module("@updatenight/env/server", () => ({ env: storage.env }));
mock.module("@updatenight/db", () => ({
	Article: memoryModel([]),
	BuilderProfile: profiles,
	CommunityPost: {
		...posts,
		create: (doc: Record<string, unknown>) =>
			store.createFails
				? Promise.reject(new Error("the store is away"))
				: posts.create(doc),
	},
	connectMongo: budgets.connectMongo,
	PostDraft: drafts,
	PostRevision: revisions,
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

const PHOTO_KEY = /^posts\/user-1\/[0-9a-f-]{36}\.jpg$/;

async function answerOf(path: string, init: RequestInit) {
	const response = await app.request(`/community${path}`, init);
	const text = await response.text();
	// An error nobody caught answers in plain text.
	const body = text.startsWith("{") ? JSON.parse(text) : null;
	return { body, status: response.status, text };
}

const send = (method: string, path: string, body?: unknown) =>
	answerOf(path, jsonInit(method, body));

function upload(bytes: Uint8Array<ArrayBuffer> | string = jpegBytes()) {
	const form = new FormData();
	form.set("file", new File([bytes], "photo.jpg", { type: "image/jpeg" }));
	return answerOf("/feed/attachments", { body: form, method: "POST" });
}

/** Uploads `count` photos as the viewer and gives their ids. */
async function uploaded(count: number): Promise<string[]> {
	const ids: string[] = [];
	for (let index = 0; index < count; index += 1) {
		ids.push((await upload()).body?.id);
	}
	return ids;
}

const named = (ids: string[]) => ids.map((id) => ({ alt: `Alt ${id}`, id }));

const publish = (ids: string[], more: object = {}) =>
	send("POST", "/feed", {
		attachments: named(ids),
		body: "Shipped it.",
		tags: ["ship"],
		type: "build-update",
		...more,
	});

const shownIds = (post: { attachments?: unknown } | undefined) =>
	((post?.attachments ?? []) as { id: string }[]).map(({ id }) => id);

const uploadOf = (id: string | undefined) =>
	uploads.rows.find((row) => row._id === id);

beforeEach(() => {
	for (const model of [drafts, posts, profiles, revisions, uploads]) {
		model.rows.length = 0;
	}
	budgets.reset();
	storage.reset();
	storage.env.POST_PHOTOS_ENABLED = "true";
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
});

describe("uploading a photo", () => {
	it("stores the photo and gives its id and size, not its storage name", async () => {
		const answer = await upload();

		expect(answer.status).toBe(201);
		const key = String(storage.calls[0]?.input.Key);
		expect(key).toMatch(PHOTO_KEY);
		expect(answer.body).toEqual({
			height: 30,
			id: expect.any(String),
			url: `${STORAGE_PUBLIC_URL}/${key}`,
			width: 40,
		});
		expect(uploads.rows).toHaveLength(1);
		expect(uploads.rows[0]).toMatchObject({
			key,
			postId: null,
			userId: "user-1",
		});
	});

	it("needs a signed-in member", async () => {
		session.viewer = null as Viewer;

		expect((await upload()).status).toBe(401);
		expect(storage.calls).toEqual([]);
	});

	it("is closed while the switch is off or there is no storage", async () => {
		storage.env.POST_PHOTOS_ENABLED = "false";
		expect((await upload()).status).toBe(503);

		storage.env.POST_PHOTOS_ENABLED = "true";
		storage.env.R2_BUCKET = undefined;
		expect((await upload()).status).toBe(503);
		expect(uploads.rows).toEqual([]);
	});

	it("needs a public profile, as posting does", async () => {
		profiles.rows.length = 0;

		expect((await upload()).status).toBe(409);
		expect(storage.calls).toEqual([]);
	});

	it("refuses a file that is not a photo, whatever its name says", async () => {
		const answer = await upload("<script>alert(1)</script>");

		expect(answer.status).toBe(400);
		expect(answer.body?.error).toEqual(expect.any(String));
		expect(storage.calls).toEqual([]);
	});

	it("refuses a photo over 8 MB", async () => {
		const answer = await upload(new Uint8Array(8 * 1024 * 1024 + 1));

		expect(answer.status).toBe(413);
		expect(answer.body?.error).toContain("8 MB");
	});

	it("refuses a request that is no form or has no file", async () => {
		expect((await send("POST", "/feed/attachments", {})).status).toBe(400);
		const empty = { body: new FormData(), method: "POST" };
		expect((await answerOf("/feed/attachments", empty)).status).toBe(400);
	});

	it("stops at the hourly limit of a member", async () => {
		const statuses: number[] = [];
		for (let index = 0; index < 61; index += 1) {
			statuses.push((await upload("no photo")).status);
		}

		expect(statuses.slice(0, 60)).not.toContain(429);
		expect(statuses[60]).toBe(429);
	});

	it("keeps no record when the storage refuses", async () => {
		storage.failPut = new Error("no room");

		await withLoggedErrors(async () => {
			expect((await upload()).status).toBe(503);
		});
		expect(uploads.rows).toEqual([]);
	});
});

describe("posting with photos", () => {
	it("shows up to four photos in the order given", async () => {
		const [a = "", b = "", c = "", d = ""] = await uploaded(4);
		const answer = await publish([c, a, d, b]);

		expect(answer.status).toBe(201);
		expect(shownIds(answer.body.post)).toEqual([c, a, d, b]);
		expect(answer.body.post.attachments[0]).toEqual({
			alt: `Alt ${c}`,
			height: 30,
			id: c,
			url: uploadOf(c)?.url,
			width: 40,
		});
		expect(uploadOf(a)?.postId).toBe(posts.rows[0]?._id);
	});

	it("refuses five photos and the same photo twice", async () => {
		const ids = await uploaded(5);

		expect((await publish(ids)).status).toBe(400);
		expect((await publish([ids[0] ?? "", ids[0] ?? ""])).status).toBe(400);
		expect(posts.rows).toEqual([]);
	});

	it("never takes a photo of another member", async () => {
		const [hers = ""] = await uploaded(1);
		session.viewer = BEN;
		const [his = ""] = await uploaded(1);

		const answer = await publish([his, hers]);

		expect(answer.status).toBe(400);
		expect(posts.rows).toEqual([]);
		// His own photo is free again, and hers was never touched.
		expect(uploadOf(his)?.postId).toBeNull();
		expect(uploadOf(hers)).toMatchObject({ postId: null, userId: "user-1" });
		expect((await publish([his])).status).toBe(201);
	});

	it("puts a photo on one post only", async () => {
		const [photo = ""] = await uploaded(1);

		expect((await publish([photo])).status).toBe(201);
		expect((await publish([photo])).status).toBe(400);
		expect(posts.rows).toHaveLength(1);
	});

	it("lets one of two posts sent at once have the photo", async () => {
		const [photo = ""] = await uploaded(1);
		const answers = await Promise.all([publish([photo]), publish([photo])]);

		expect(answers.map(({ status }) => status).sort()).toEqual([201, 400]);
	});

	it("frees the photos when the post could not be saved", async () => {
		const [photo = ""] = await uploaded(1);
		store.createFails = true;
		await withLoggedErrors(async () => {
			expect((await publish([photo])).status).toBe(500);
		});
		store.createFails = false;

		expect((await publish([photo])).status).toBe(201);
	});

	it("keeps the storage name out of the feed", async () => {
		const [photo = ""] = await uploaded(1);
		await publish([photo]);
		session.viewer = BEN;

		const feed = await send("GET", "/feed");

		expect(feed.text).toContain(photo);
		expect(feed.text).not.toContain('"key"');
		expect(feed.text).not.toContain('"bytes"');
	});
});

describe("taking a photo back", () => {
	it("makes it unusable and leaves the file in the storage", async () => {
		const [photo = ""] = await uploaded(1);

		const answer = await send("DELETE", `/feed/attachments/${photo}`);

		expect(answer.status).toBe(204);
		expect((await publish([photo])).status).toBe(400);
		expect(uploadOf(photo)).toBeDefined();
		expect(storage.commands()).toEqual(["put"]);
	});

	it("is for its owner, and not once it is on a post", async () => {
		const [photo = "", posted = ""] = await uploaded(2);
		await publish([posted]);
		const remove = (id: string) => send("DELETE", `/feed/attachments/${id}`);

		expect((await remove(posted)).status).toBe(404);
		expect((await remove("not-an-id")).status).toBe(404);
		session.viewer = BEN;
		expect((await remove(photo)).status).toBe(404);
		expect(uploadOf(photo)?.removedAt).toBeNull();
		session.viewer = null as Viewer;
		expect((await remove(photo)).status).toBe(401);
	});

	it("keeps a photo that a saved draft still holds", async () => {
		const [photo = ""] = await uploaded(1);
		drafts.rows.push({
			_id: memoryId(),
			photos: [{ alt: "", id: photo, name: "a.jpg", url: "" }],
			userId: "user-1",
		});

		expect((await send("DELETE", `/feed/attachments/${photo}`)).status).toBe(
			204
		);
		expect((await publish([photo])).status).toBe(201);
	});
});

describe("editing a post", () => {
	async function posted(count: number) {
		const ids = await uploaded(count);
		await publish(ids);
		return { id: String(posts.rows[0]?._id), ids };
	}
	const edit = (id: string, change: object) =>
		send("PATCH", `/posts/${id}`, { body: "Shipped it again.", ...change });

	it("changes the text and keeps photos and tags that are not named", async () => {
		const { id, ids } = await posted(2);

		const answer = await edit(id, {});

		expect(answer.status).toBe(200);
		expect(answer.body?.post.body).toBe("Shipped it again.");
		expect(answer.body?.post.tags).toEqual(["ship"]);
		expect(shownIds(answer.body.post)).toEqual(ids);
	});

	it("reorders, removes, adds and describes photos", async () => {
		const { id, ids } = await posted(2);
		const [first = "", second = ""] = ids;
		const [fresh = ""] = await uploaded(1);

		const answer = await edit(id, {
			attachments: [
				{ alt: "The new page", id: second },
				{ alt: "", id: fresh },
			],
			tags: ["Launch"],
		});

		expect(shownIds(answer.body.post)).toEqual([second, fresh]);
		expect(answer.body?.post.attachments[0].alt).toBe("The new page");
		expect(answer.body?.post.tags).toEqual(["launch"]);
		// The photo taken off can come back to this post, but to no other.
		expect((await publish([first])).status).toBe(400);
		const back = await edit(id, { attachments: named([first]) });
		expect(shownIds(back.body.post)).toEqual([first]);
		expect(storage.files.has(String(uploadOf(first)?.key))).toBe(true);
	});

	it("takes all photos off with an empty list", async () => {
		const { id } = await posted(1);

		const answer = await edit(id, { attachments: [] });

		expect(answer.status).toBe(200);
		expect(shownIds(answer.body.post)).toEqual([]);
		expect(posts.rows[0]).not.toHaveProperty("attachments");
	});

	it("changes nothing when a photo is not the author's", async () => {
		const { id, ids } = await posted(1);
		const [own = ""] = await uploaded(1);
		session.viewer = BEN;
		const [foreign = ""] = await uploaded(1);
		session.viewer = ADA;

		const answer = await edit(id, { attachments: named([own, foreign]) });

		expect(answer.status).toBe(400);
		expect(posts.rows[0]?.body).toBe("Shipped it.");
		expect(shownIds(posts.rows[0])).toEqual(ids);
		expect(uploadOf(own)?.postId).toBeNull();
	});

	it("is for the author of a post that is still there", async () => {
		const { id } = await posted(1);

		session.viewer = BEN;
		expect((await edit(id, {})).status).toBe(404);
		session.viewer = null as Viewer;
		expect((await edit(id, {})).status).toBe(401);
		session.viewer = ADA;
		expect((await edit("not-an-id", {})).status).toBe(404);
		expect((await edit(id, { body: "" })).status).toBe(400);
		Object.assign(posts.rows[0] ?? {}, { status: "hidden" });
		expect((await edit(id, {})).status).toBe(404);
		// An article is changed on its own page, not here.
		Object.assign(posts.rows[0] ?? {}, {
			article: { title: "Notes" },
			status: "published",
		});
		expect((await edit(id, {})).status).toBe(404);
		expect(posts.rows[0]?.body).toBe("Shipped it.");
	});
});

describe("deleting a post with photos", () => {
	it("takes the photos off the mark and their files from the public address", async () => {
		const ids = await uploaded(1);
		await publish(ids);
		const id = String(posts.rows[0]?._id);
		// With an answer below it, the post stays as an empty mark.
		Object.assign(posts.rows[0] ?? {}, { replyCount: 1 });
		posts.rows.push({
			_id: memoryId(),
			authorId: "user-2",
			body: "Nice",
			createdAt: new Date(),
			deletedAt: null,
			replyToId: id,
			rootId: id,
			status: "published",
			type: "reply",
		});

		const answer = await send("DELETE", `/posts/${id}`);

		expect(answer.status).toBeLessThan(300);
		const mark = posts.rows.find((row) => row._id === id);
		expect(mark?.attachments ?? []).toEqual([]);
		expect(storage.commands()).toEqual(["put", "copy", "delete"]);
		expect([...storage.files]).toEqual([String(uploads.rows[0]?.hiddenKey)]);
		expect(uploads.rows).toHaveLength(1);
		expect((await publish(ids)).status).toBe(400);
	});
});
