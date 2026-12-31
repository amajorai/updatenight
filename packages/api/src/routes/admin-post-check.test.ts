import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	appWithViewer,
	jsonInit,
	type Viewer,
} from "../../test-fixtures/test-app.ts";

// The text of an article in the automatic check, and the posts it could not
// read: an admin sees them, and keeps or hides each.
const ARTICLE_ID = "66db0000000000000000cc01";
const POST_ID = "66db0000000000000000cc02";
const HOUR_MS = 60 * 60 * 1000;

const admin: Viewer = {
	email: "admin@example.test",
	id: "66db0000000000000000aaaa",
	role: "admin",
};
const articles = memoryModel([]);
const audits = memoryModel([]);
const checks = memoryModel([]);
const posts = memoryModel([]);
const reports = memoryModel([]);

mock.module("@updatenight/db", () => ({
	Article: articles,
	AuditLog: audits,
	CommunityPost: posts,
	PostCheck: checks,
	Report: reports,
}));

const { adminPostCheck } = await import("./admin-post-check.ts");
const { postCheckStore } = await import("../lib/post-check/store.ts");
const { MAX_TRIES } = await import("../lib/post-check/job.ts");
const app = appWithViewer("/admin", adminPostCheck, () => admin);

const row = (id: string, more: Doc = {}): Doc => ({
	_id: id,
	authorHandle: "ada",
	authorName: "Ada",
	body: "My words",
	createdAt: new Date(),
	deletedAt: null,
	ownerPublic: true,
	replyCount: 0,
	replyToId: null,
	status: "published",
	tags: [],
	updatedAt: new Date(),
	...more,
});
const failed = (postId: string, tries: number) =>
	checks.rows.push({ postId, result: "failed", textHash: "h", tries });
const unread = async () =>
	(await (await app.request("/admin/post-check/unread")).json()) as Doc[];
const act = (id: string, action: string) =>
	app.request(`/admin/post-check/${id}`, jsonInit("POST", { action }));
const post = (id: string) => posts.rows.find((one) => one._id === id) as Doc;

beforeEach(() => {
	for (const model of [articles, audits, checks, posts, reports]) {
		model.rows.length = 0;
	}
	posts.rows.push(
		row(ARTICLE_ID, { article: { title: "A title" }, body: "A title" }),
		row(POST_ID)
	);
	articles.rows.push({ _id: ARTICLE_ID, markdown: "Words far down." });
});

describe("the text of an article", () => {
	const read = async () => {
		const found = await postCheckStore.recentPosts(new Date(0));
		return found.find(({ id }) => id === ARTICLE_ID);
	};

	it("is read with its post, and a plain post has none", async () => {
		const found = await postCheckStore.recentPosts(new Date(0));
		expect(
			Object.fromEntries(found.map(({ article, id }) => [id, article]))
		).toEqual({ [ARTICLE_ID]: "Words far down.", [POST_ID]: undefined });
	});

	it("holds the article only while it still has that text", async () => {
		const first = await read();
		if (!first) {
			throw new Error("the article was not read");
		}
		const verdict = { hold: true, reason: "spam", why: "" } as const;
		articles.rows[0] = { _id: ARTICLE_ID, markdown: "Better words." };
		expect(await postCheckStore.hold(first, verdict)).toBe(false);
		expect(post(ARTICLE_ID).status).toBe("published");
		expect(reports.rows[0]?.status).toBe("dismissed");

		articles.rows[0] = { _id: ARTICLE_ID, markdown: "Words far down." };
		expect(await postCheckStore.hold(first, verdict)).toBe(true);
		expect(post(ARTICLE_ID).status).toBe("hidden");
	});
});

describe("the posts that could not be read", () => {
	it("show after the last try, or after a long wait", async () => {
		failed(ARTICLE_ID, MAX_TRIES);
		failed(POST_ID, 1);
		expect(await unread()).toMatchObject([
			{ article: true, body: "A title", gaveUp: true, id: ARTICLE_ID },
		]);
		// Liked just now, which sets only `updatedAt`.
		post(POST_ID).createdAt = new Date(Date.now() - 2 * HOUR_MS);
		const waiting = (await unread()).find(({ id }) => id === POST_ID);
		expect(waiting?.gaveUp).toBe(false);
	});

	it("leave out what nobody sees and what was read later", async () => {
		failed(ARTICLE_ID, MAX_TRIES);
		failed(POST_ID, MAX_TRIES);
		post(ARTICLE_ID).status = "hidden";
		Object.assign(checks.rows[1] as Doc, { result: "ok", tries: 0 });
		expect(await unread()).toEqual([]);
	});

	it("leave the list when an admin keeps or hides them", async () => {
		failed(ARTICLE_ID, MAX_TRIES);
		failed(POST_ID, MAX_TRIES);
		expect((await act(ARTICLE_ID, "keep")).status).toBe(200);
		expect((await act(POST_ID, "hide")).status).toBe(200);
		expect(post(ARTICLE_ID).status).toBe("published");
		expect(post(POST_ID).status).toBe("hidden");
		expect(await unread()).toEqual([]);
		expect(audits.rows.map(({ action }) => action)).toEqual([
			"post-check.keep",
			"post-check.hide",
		]);
		expect((await act(POST_ID, "hide")).status).toBe(404);
		expect((await act(POST_ID, "delete")).status).toBe(400);
	});
});
