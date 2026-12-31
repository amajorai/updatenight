import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeStorage } from "../../../test-fixtures/fake-storage.ts";
import { memoryModel } from "../../../test-fixtures/memory-model.ts";
import { fakeBudgetDatabase } from "../../../test-fixtures/public-write-budgets.ts";

// The edit of a post from the chat follows the rule of the edit form: only a
// published post changes, on approval and on undo alike.

const budgets = fakeBudgetDatabase();
const storage = fakeStorage();
const posts = memoryModel([]);
const revisions = memoryModel([]);

mock.module("@aws-sdk/client-s3", () => storage.s3Module);
mock.module("@updatenight/env/server", () => ({ env: storage.env }));
mock.module("@updatenight/db", () => ({
	BuilderProfile: memoryModel([]),
	CommunityPost: posts,
	connectMongo: budgets.connectMongo,
	PostDraft: memoryModel([]),
	PostRevision: revisions,
	PostUpload: memoryModel([]),
	ShowcaseProject: memoryModel([]),
	View: budgets.View,
}));

const { deletePostTool, editPostTool } = await import("./agent-tools-posts.ts");

const ADA = "user-ada";
const POST_ID = "0000000000000000000000aa";
const NOT_PUBLISHED =
	"That post is hidden or waiting for review, so it cannot be changed right now.";
const CHANGED =
	"The post changed or is gone since I asked, so I left it alone.";

const prepare = (userId = ADA) =>
	editPostTool.prepare(userId, { body: "Second words", postId: POST_ID });
const stored = () => posts.rows[0];
const setStored = (fields: Record<string, unknown>) =>
	Object.assign(posts.rows[0] ?? {}, fields);

beforeEach(() => {
	posts.rows.length = 0;
	revisions.rows.length = 0;
	posts.rows.push({
		_id: POST_ID,
		authorId: ADA,
		body: "First words",
		createdAt: new Date("2026-12-01T00:00:00Z"),
		deletedAt: null,
		status: "published",
		tags: ["ship"],
		type: "discussion",
	});
});

describe("editing a post from the chat", () => {
	it("changes a published post, and undo puts it back", async () => {
		const { args } = await prepare();
		const { undo } = await editPostTool.apply(ADA, args);
		expect(stored()?.body).toBe("Second words");

		await editPostTool.undo(ADA, undo);
		expect(stored()?.body).toBe("First words");
		// Both changes are in the edit history of the post.
		expect(revisions.rows.map(({ body }) => body)).toEqual([
			"First words",
			"Second words",
		]);
	});

	// Moderators hide a post, and the automatic check holds one, with the same
	// status; a held post also has an open report.
	it("refuses a hidden or held post before it asks for approval", async () => {
		setStored({ status: "hidden" });
		await expect(prepare()).rejects.toThrow(NOT_PUBLISHED);
		// Also when the post is found as the latest one.
		await expect(
			editPostTool.prepare(ADA, { body: "Second words" })
		).rejects.toThrow(NOT_PUBLISHED);
	});

	it("leaves a post alone that was hidden or held before the approval", async () => {
		const { args } = await prepare();
		setStored({ status: "hidden" });

		await expect(editPostTool.apply(ADA, args)).rejects.toThrow(NOT_PUBLISHED);
		expect(stored()?.body).toBe("First words");
	});

	it("does not undo an edit of a post that is hidden or held since", async () => {
		const { args } = await prepare();
		const { undo } = await editPostTool.apply(ADA, args);
		setStored({ status: "hidden" });

		await expect(editPostTool.undo(ADA, undo)).rejects.toThrow(NOT_PUBLISHED);
		expect(stored()?.body).toBe("Second words");
	});

	it("still says when the post changed, and never reaches another member's", async () => {
		const { args } = await prepare();
		setStored({ body: "Other words" });
		await expect(editPostTool.apply(ADA, args)).rejects.toThrow(CHANGED);

		await expect(prepare("user-grace")).rejects.toThrow(
			"I can only change your own posts"
		);
		expect(stored()?.body).toBe("Other words");
	});
});

describe("deleting a post from the chat", () => {
	it("says that the replies stay, and leaves them", async () => {
		expect(deletePostTool.description).toContain("Replies stay");
		expect(deletePostTool.description).not.toContain("likes and replies");

		setStored({ likedBy: ["user-grace"], replyCount: 1 });
		posts.rows.push({
			_id: "0000000000000000000000bb",
			authorId: "user-grace",
			body: "Nice",
			deletedAt: null,
			replyToId: POST_ID,
			status: "published",
			type: "reply",
		});
		const { args } = await deletePostTool.prepare(ADA, { postId: POST_ID });
		await deletePostTool.apply(ADA, args);
		expect(posts.rows).toHaveLength(2);
		expect(stored()).toMatchObject({ body: "", likedBy: [] });
		expect(posts.rows[1]).toMatchObject({ body: "Nice", deletedAt: null });
	});
});
