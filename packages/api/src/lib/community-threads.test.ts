import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../test-fixtures/memory-model.ts";

// The posts above a reply, for somebody who reported one of them.

const POST = "aa0000000000000000000001";
const ANSWER = "aa0000000000000000000002";
const REPLY = "aa0000000000000000000003";

const posts = memoryModel([]);
const reports = memoryModel([]);

mock.module("@updatenight/db", () => ({
	CommunityPost: posts,
	Entry: memoryModel([]),
	News: memoryModel([]),
	Report: reports,
}));

const { loadPostThread } = await import("./community-threads.ts");

function row(id: string, replyToId: string | null): Doc {
	return {
		_id: id,
		authorHandle: "ada",
		authorId: "user-1",
		authorName: "Ada",
		body: `Words of ${id}`,
		createdAt: new Date("2026-12-01T00:00:00.000Z"),
		deletedAt: null,
		likedBy: [],
		ownerPublic: true,
		replyCount: 0,
		replyToId,
		rootId: replyToId ? POST : null,
		status: "published",
		tags: [],
		target: null,
		type: replyToId ? "reply" : "discussion",
	};
}

const above = async (viewerId?: string) => {
	const thread = await loadPostThread(REPLY, { limit: 20, page: 1 }, viewerId);
	return thread?.ancestors.map(({ body, gone, id }) => ({ body, gone, id }));
};

beforeEach(() => {
	posts.rows.length = 0;
	reports.rows.length = 0;
	posts.rows.push(row(POST, null), row(ANSWER, POST), row(REPLY, ANSWER));
	reports.rows.push({
		_id: "bb0000000000000000000001",
		reporterId: "user-2",
		targetId: ANSWER,
		targetType: "reply",
	});
});

describe("the posts above a reply", () => {
	it("keep the place of one the viewer reported, without its words", async () => {
		expect(await above("user-2")).toEqual([
			{ body: `Words of ${POST}`, gone: undefined, id: POST },
			{ body: "", gone: "unavailable", id: ANSWER },
		]);
	});

	it("are whole for everybody else", async () => {
		const whole = [POST, ANSWER].map((id) => ({
			body: `Words of ${id}`,
			gone: undefined,
			id,
		}));
		expect(await above("user-3")).toEqual(whole);
		expect(await above()).toEqual(whole);
	});
});
