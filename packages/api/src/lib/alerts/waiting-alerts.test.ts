import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../../test-fixtures/memory-model.ts";

// The alerts about a new post wait for the automatic check: which go out,
// when, and that none goes out twice.
const NOW = new Date("2026-06-01T12:00:00.000Z");
const PARENT_ID = "66db0000000000000000cc01";
const POST_ID = "66db0000000000000000cc02";
const REPLY_ID = "66db0000000000000000cc03";
const MINUTE_MS = 60_000;

const posts: Doc[] = [];
const checks: Doc[] = [];
const sent: Doc[] = [];
let parentUnreadable = false;

const CommunityPost = memoryModel(posts);
const { findById } = CommunityPost;
CommunityPost.findById = (id) => {
	if (parentUnreadable) {
		throw new Error("database away");
	}
	return findById(id);
};

mock.module("@updatenight/db", () => ({
	CommunityPost,
	PostCheck: memoryModel(checks),
}));
mock.module("./events.ts", () => ({
	alertNewPost: (alert: Doc) => sent.push({ kind: "post", ...alert }),
	alertReply: (alert: Doc) => sent.push({ kind: "reply", ...alert }),
	fireAlert: () => undefined,
}));

const { alertsWait, LONGEST_WAIT_MS, sendWaitingAlerts } = await import(
	"./waiting-alerts.ts"
);

const ago = (ms: number) => new Date(NOW.getTime() - ms);
const row = (id: string, more: Doc = {}): Doc => ({
	_id: id,
	alertsWaitSince: ago(MINUTE_MS),
	authorId: "wyn",
	authorName: "Wyn",
	body: "My **log reader** is out",
	deletedAt: null,
	replyToId: null,
	status: "published",
	type: "discussion",
	...more,
});
const find = (id: string) => posts.find((post) => post._id === id) as Doc;
const checked = (postId: string, result: string) =>
	checks.push({ postId, result });

beforeEach(() => {
	checks.length = 0;
	sent.length = 0;
	parentUnreadable = false;
	posts.splice(
		0,
		posts.length,
		row(PARENT_ID, { alertsWaitSince: undefined, authorId: "ivo" }),
		row(POST_ID),
		row(REPLY_ID, { body: "Nice", replyToId: PARENT_ID, type: "reply" })
	);
});

describe("the alerts about a new post", () => {
	it("wait until the check has read it", async () => {
		expect(await sendWaitingAlerts(NOW, true)).toBe(0);
		checked(POST_ID, "failed");
		expect(await sendWaitingAlerts(NOW, true)).toBe(0);
		expect(sent).toEqual([]);
		checks.length = 0;
		checked(POST_ID, "ok");
		expect(await sendWaitingAlerts(NOW, true)).toBe(1);
		expect(sent).toEqual([
			{
				actorId: "wyn",
				actorName: "Wyn",
				kind: "post",
				postId: POST_ID,
				text: "My log reader is out",
			},
		]);
	});

	it("tell the author of what a reply answers", async () => {
		checked(REPLY_ID, "ok");
		await sendWaitingAlerts(NOW, true);
		expect(sent).toMatchObject([
			{ kind: "reply", parentAuthorId: "ivo", postId: REPLY_ID, text: "Nice" },
		]);
	});

	it("wait for the next turn when a read fails, and hold up no other", async () => {
		find(REPLY_ID).alertsWaitSince = ago(2 * MINUTE_MS);
		checked(REPLY_ID, "ok");
		checked(POST_ID, "ok");
		parentUnreadable = true;
		expect(await sendWaitingAlerts(NOW, true)).toBe(1);
		expect(sent).toMatchObject([{ kind: "post", postId: POST_ID }]);
		parentUnreadable = false;
		expect(await sendWaitingAlerts(NOW, true)).toBe(1);
		expect(sent[1]).toMatchObject({
			kind: "reply",
			parentAuthorId: "ivo",
			postId: REPLY_ID,
		});
	});

	it("never go out for a post that is held or deleted", async () => {
		find(POST_ID).status = "hidden";
		checked(POST_ID, "held");
		find(REPLY_ID).deletedAt = NOW;
		checked(REPLY_ID, "ok");
		expect(await sendWaitingAlerts(NOW, true)).toBe(0);
		// Shown again by an admin later: still no late alert.
		find(POST_ID).status = "published";
		const later = new Date(NOW.getTime() + 2 * LONGEST_WAIT_MS);
		expect(await sendWaitingAlerts(later, true)).toBe(0);
		expect(sent).toEqual([]);
	});

	it("never go out for a post whose author went private, but do for a reply", async () => {
		find(POST_ID).ownerPublic = false;
		find(REPLY_ID).ownerPublic = false;
		checked(POST_ID, "ok");
		checked(REPLY_ID, "ok");
		expect(await sendWaitingAlerts(NOW, true)).toBe(1);
		expect(sent).toMatchObject([{ kind: "reply", postId: REPLY_ID }]);
	});

	it("go out after five minutes when the check never answers", async () => {
		find(POST_ID).alertsWaitSince = ago(LONGEST_WAIT_MS);
		find(REPLY_ID).alertsWaitSince = ago(LONGEST_WAIT_MS - 1);
		expect(await sendWaitingAlerts(NOW, true)).toBe(1);
		expect(sent).toMatchObject([{ postId: POST_ID }]);
	});

	it("go out at once when the check was turned off meanwhile", async () => {
		expect(await sendWaitingAlerts(NOW, false)).toBe(2);
	});

	it("go out once, also when two servers look at the same time", async () => {
		checked(POST_ID, "ok");
		await Promise.all([
			sendWaitingAlerts(NOW, true),
			sendWaitingAlerts(NOW, true),
		]);
		await sendWaitingAlerts(NOW, true);
		expect(sent).toHaveLength(1);
		expect(find(POST_ID).alertsWaitSince).toBeUndefined();
	});
});

describe("a new post", () => {
	it("only waits while the check is on", () => {
		const { OPENCODE_API_KEY, POST_CHECK_ENABLED } = process.env;
		try {
			process.env.OPENCODE_API_KEY = "made-up";
			process.env.POST_CHECK_ENABLED = "false";
			expect(alertsWait()).toEqual({});
			process.env.POST_CHECK_ENABLED = "true";
			expect(alertsWait().alertsWaitSince).toBeInstanceOf(Date);
		} finally {
			process.env.OPENCODE_API_KEY = OPENCODE_API_KEY ?? "";
			process.env.POST_CHECK_ENABLED = POST_CHECK_ENABLED ?? "";
		}
	});
});
