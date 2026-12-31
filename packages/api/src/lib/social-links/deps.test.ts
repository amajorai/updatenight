import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../../test-fixtures/memory-model.ts";

// The post that a copy is made of: only while it is public here, and until
// when it waits for the automatic check.
const POST_ID = "66db0000000000000000dd01";
const SINCE = new Date("2026-12-28T10:00:00Z");
const posts: Doc[] = [];

mock.module("@updatenight/db", () => ({
	CommunityPost: memoryModel(posts),
	connectMongo: async () => undefined,
}));
mock.module("../alerts/events.ts", () => ({
	alertNewPost: () => undefined,
	alertReply: () => undefined,
	fireAlert: () => undefined,
}));

const { socialLinksDeps } = await import("./deps.ts");
const { LONGEST_WAIT_MS } = await import("../alerts/waiting-alerts.ts");

const read = (userId = "ada") => socialLinksDeps.readPost(POST_ID, userId);
const change = (fields: Doc) => Object.assign(posts[0] ?? {}, fields);

beforeEach(() => {
	posts.splice(0, posts.length, {
		_id: POST_ID,
		alertsWaitSince: SINCE,
		authorId: "ada",
		body: "Hello",
		deletedAt: null,
		ownerPublic: true,
		status: "published",
	});
});

describe("the post of a copy", () => {
	it("waits as long as its alerts do", async () => {
		expect(await read()).toEqual({
			body: "Hello",
			waitsUntil: new Date(SINCE.getTime() + LONGEST_WAIT_MS),
		});
		change({ alertsWaitSince: undefined });
		expect(await read()).toEqual({ body: "Hello", waitsUntil: null });
	});

	it("is not there for others, or once it is held, private or deleted", async () => {
		expect(await read("grace")).toBeNull();
		for (const [gone, back] of [
			[{ status: "hidden" }, { status: "published" }],
			[{ ownerPublic: false }, { ownerPublic: true }],
			[{ deletedAt: SINCE }, { deletedAt: null }],
		]) {
			change(gone as Doc);
			expect(await read()).toBeNull();
			change(back as Doc);
		}
	});
});
