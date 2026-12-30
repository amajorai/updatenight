import { beforeEach, describe, expect, it, mock } from "bun:test";
import {
	ADA,
	BEN,
	historyStore,
	type Member,
	MODERATOR,
} from "../../test-fixtures/history-store.ts";
import {
	appWithViewer,
	jsonInit,
	roleGuards,
} from "../../test-fixtures/test-app.ts";

// Who may read the edit history of a post or reply, and what a moderator does
// to it. Followed through an in-memory store.

const store = historyStore();
const session = { viewer: ADA as Member | null };

mock.module("@aws-sdk/client-s3", () => store.storage.s3Module);
mock.module("@updatenight/auth", () => ({ auth: {} }));
mock.module("@updatenight/db", () => store.db);
mock.module("@updatenight/env/server", () => ({ env: store.storage.env }));
mock.module("../middleware/guards.ts", () => roleGuards(() => session.viewer));

const { community } = await import("./community.ts");
const { admin } = await import("./admin.ts");
const app = appWithViewer("/community", community, () => session.viewer);
app.route("/admin", admin);

interface ReadVersion {
	at: string;
	byModerator?: true;
	content: { attachments: { id: string }[]; body: string } | null;
	current?: boolean;
	editor?: string;
	hiddenFromPublic?: string;
	version: number;
}

async function call(
	viewer: Member | null,
	method: string,
	path: string,
	body?: unknown
) {
	session.viewer = viewer;
	const response = await app.request(path, jsonInit(method, body));
	const text = await response.text();
	return {
		body: text.startsWith("{") ? JSON.parse(text) : null,
		status: response.status,
		text,
	};
}

const read = (viewer: Member | null, id: string) =>
	call(viewer, "GET", `/community/posts/${id}/history`);
const readAll = (viewer: Member | null, id: string) =>
	call(viewer, "GET", `/admin/posts/${id}/history`);
const edit = (id: string, body: string, more: object = {}) =>
	call(ADA, "PATCH", `/community/posts/${id}`, { body, ...more });
const moderate = (id: string, body: string) =>
	call(MODERATOR, "PATCH", `/admin/posts/${id}`, { body });
const setRemoved = (
	viewer: Member | null,
	id: string,
	version: number,
	removed: boolean
) =>
	call(viewer, "PATCH", `/admin/posts/${id}/history/${version}`, { removed });

const wordsOf = (answer: { body: { versions: ReadVersion[] } | null }) =>
	answer.body?.versions.map(({ content }) => content?.body ?? null);

const photo = (id: string) => ({
	alt: `Alt ${id}`,
	height: 30,
	id,
	key: `posts/user-1/${id}.jpg`,
	url: `https://files.example.test/${id}.jpg`,
	width: 40,
});

/** A post of Ada with one edit, unless `more` says otherwise. */
async function editedPost(more: Record<string, unknown> = {}) {
	const id = store.addPost(more);
	expect((await edit(id, "Second words")).status).toBe(200);
	return id;
}

beforeEach(() => {
	store.reset();
	session.viewer = ADA;
});

describe("who may read the history", () => {
	it("is everyone who can open the post: signed out, a member, the author", async () => {
		const id = await editedPost();

		for (const viewer of [null, BEN, ADA]) {
			const answer = await read(viewer, id);
			expect(answer.status).toBe(200);
			expect(wordsOf(answer)).toEqual(["Second words", "First words"]);
			expect(answer.body.dropped).toBe(false);
		}
	});

	it("works the same for a reply", async () => {
		const id = await editedPost({
			ownerPublic: false,
			rootId: store.addPost(),
			type: "reply",
		});

		expect(wordsOf(await read(null, id))).toEqual([
			"Second words",
			"First words",
		]);
	});

	it("gives a post without edits its one version, with when it was posted", async () => {
		const id = store.addPost();

		const answer = await read(null, id);

		expect(answer.body.versions).toEqual([
			{
				at: (store.postOf(id)?.createdAt as Date).toISOString(),
				content: {
					attachments: [],
					body: "First words",
					tags: ["ship"],
					type: "discussion",
				},
				version: 0,
			},
		]);
	});

	it("is nobody but the author for a post of a private profile", async () => {
		const id = await editedPost({ ownerPublic: false });

		expect((await read(null, id)).status).toBe(404);
		expect((await read(BEN, id)).status).toBe(404);
		expect((await read(ADA, id)).status).toBe(200);
	});

	it("is only the moderators for a hidden post", async () => {
		const id = await editedPost();
		Object.assign(store.postOf(id) ?? {}, { status: "hidden" });

		for (const viewer of [null, BEN, ADA, MODERATOR]) {
			expect((await read(viewer, id)).status).toBe(404);
		}
		const all = await readAll(MODERATOR, id);
		expect(all.body.state).toBe("hidden");
		expect(wordsOf(all)).toEqual(["Second words", "First words"]);
	});

	it("has no history for an article or an id that is none", async () => {
		const id = store.addPost({ article: { title: "Notes" } });

		expect((await read(ADA, id)).status).toBe(404);
		expect((await readAll(MODERATOR, id)).status).toBe(404);
		expect((await read(ADA, "not-an-id")).status).toBe(404);
		expect((await readAll(MODERATOR, "not-an-id")).status).toBe(404);
	});

	it("keeps the view of the moderators to moderators", async () => {
		const id = await editedPost();

		expect((await readAll(null, id)).status).toBe(401);
		expect((await readAll(ADA, id)).status).toBe(403);
		expect((await setRemoved(ADA, id, 0, true)).status).toBe(403);
		const change = await call(ADA, "PATCH", `/admin/posts/${id}`, {
			body: "No",
		});
		expect(change.status).toBe(403);
		expect(store.postOf(id)?.body).toBe("Second words");
	});
});

describe("the history of a deleted post", () => {
	it("stays for moderators only, with the last version, when nothing of the post is left", async () => {
		const id = await editedPost({ attachments: [photo("one")] });

		await call(ADA, "DELETE", `/community/posts/${id}`);

		expect(store.postOf(id)).toBeUndefined();
		for (const viewer of [null, BEN, ADA]) {
			expect((await read(viewer, id)).status).toBe(404);
		}
		const all = await readAll(MODERATOR, id);
		expect(all.body).toMatchObject({
			author: { handle: "ada", name: "Ada" },
			state: "deleted",
		});
		expect(wordsOf(all)).toEqual(["Second words", "First words"]);
		expect(
			all.body.versions.map(({ current }: ReadVersion) => current)
		).toEqual([false, false]);
	});

	it("stays closed to everyone else while replies keep its place", async () => {
		const id = await editedPost();
		store.addPost({ replyToId: id, rootId: id, type: "reply" });

		await call(ADA, "DELETE", `/community/posts/${id}`);

		expect(store.postOf(id)?.deletedAt).toBeInstanceOf(Date);
		const answer = await read(ADA, id);
		expect(answer.status).toBe(404);
		expect(answer.text).not.toContain("words");
		expect(wordsOf(await readAll(MODERATOR, id))).toEqual([
			"Second words",
			"First words",
		]);
	});

	it("says nothing was kept for a post that never changed", async () => {
		const id = store.addPost();
		await call(ADA, "DELETE", `/community/posts/${id}`);

		expect((await readAll(MODERATOR, id)).status).toBe(404);
		expect(store.revisions.rows).toEqual([]);
	});
});

describe("a moderator who edits a post", () => {
	it("is marked, logged, and leaves the text before to moderators", async () => {
		const id = await editedPost();

		const answer = await moderate(id, "Clean words");

		expect(answer.status).toBe(200);
		expect(answer.body.post).toMatchObject({
			body: "Clean words",
			edited: { byModerator: true },
			tags: ["ship"],
		});
		const open = await read(BEN, id);
		expect(wordsOf(open)).toEqual(["Clean words", null, null]);
		expect(open.body.versions[0].byModerator).toBe(true);
		expect(open.text).not.toContain("Second words");
		// Others hear that it was a moderator, not which one.
		expect(open.text).not.toContain("Mia");

		const all = await readAll(MODERATOR, id);
		expect(wordsOf(all)).toEqual([
			"Clean words",
			"Second words",
			"First words",
		]);
		expect(all.body.versions[0]).toMatchObject({
			byModerator: true,
			current: true,
			editor: "Mia",
		});
		expect(all.body.versions[1]).toMatchObject({
			editor: "Ada",
			hiddenFromPublic: "moderated",
		});
		expect(store.auditLog.rows).toEqual([
			expect.objectContaining({
				action: "post.edit",
				actorId: MODERATOR.id,
				meta: { postId: id, version: 2 },
				targetId: `post:${id}`,
			}),
		]);
	});

	it("shows also in the minutes after posting, and the author can not undo it", async () => {
		const id = store.addPost({ createdAt: new Date(), type: "reply" });

		await moderate(id, "Clean words");
		const later = await edit(id, "First words");

		expect(later.status).toBe(409);
		expect(wordsOf(await read(null, id))).toEqual(["Clean words", null]);
		expect(store.auditLog.rows[0]?.targetId).toBe(`reply:${id}`);
	});

	it("logs nothing when the words stay the same, and finds no deleted post", async () => {
		const id = store.addPost();

		expect((await moderate(id, "First words")).status).toBe(200);
		expect(store.auditLog.rows).toEqual([]);
		expect(store.revisions.rows).toEqual([]);

		Object.assign(store.postOf(id) ?? {}, { deletedAt: new Date() });
		expect((await moderate(id, "Clean words")).status).toBe(404);
		expect((await moderate("not-an-id", "Clean words")).status).toBe(404);
	});
});

describe("a version a moderator removed", () => {
	it("goes from the public history with its photos, and can come back", async () => {
		const id = store.addPost({ attachments: [photo("secret")] });
		await edit(id, "Second words", { attachments: [] });
		const before = await read(null, id);
		expect(before.body.versions[1].content.attachments).toEqual([
			{
				alt: "Alt secret",
				height: 30,
				id: "secret",
				url: "https://files.example.test/secret.jpg",
				width: 40,
			},
		]);

		expect((await setRemoved(MODERATOR, id, 0, true)).status).toBe(200);

		for (const viewer of [null, BEN, ADA]) {
			const answer = await read(viewer, id);
			expect(wordsOf(answer)).toEqual(["Second words", null]);
			expect(answer.text).not.toContain("secret");
		}
		const all = await readAll(MODERATOR, id);
		expect(all.body.versions[1]).toMatchObject({
			content: { attachments: [{ id: "secret" }], body: "First words" },
			hiddenFromPublic: "removed",
		});

		expect((await setRemoved(MODERATOR, id, 0, false)).status).toBe(200);
		expect(wordsOf(await read(null, id))).toEqual([
			"Second words",
			"First words",
		]);
		expect(
			store.auditLog.rows.map(({ action, meta }) => [action, meta])
		).toEqual([
			["post.version_remove", { postId: id, version: 0 }],
			["post.version_restore", { postId: id, version: 0 }],
		]);
	});

	it("is never the version the post shows, or one that is not there", async () => {
		const id = await editedPost();

		for (const version of [1, 7]) {
			expect((await setRemoved(MODERATOR, id, version, true)).status).toBe(404);
		}
		expect(store.auditLog.rows).toEqual([]);
	});
});
