import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	appWithViewer,
	jsonInit,
	roleGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";

// A report is taken only for what the person can open; everything else gets
// one and the same answer.
const ID = "66db0000000000000000bb01";
const MISSING_ID = "66db0000000000000000bbff";

const viewer: Viewer = { email: "cy@example.test", id: "cy", role: "user" };
const reported: Doc[] = [];
const posts: Doc[] = [];
const items: Doc[] = [];

mock.module("@updatenight/auth", () => ({ auth: {} }));
mock.module("../middleware/guards.ts", () => roleGuards(() => viewer));
mock.module("@updatenight/db", () => ({
	CommunityPost: memoryModel(posts),
	Entry: memoryModel(items),
	News: memoryModel(items),
	Report: memoryModel(reported, { createdAt: new Date() }),
	TodoItem: memoryModel([]),
}));

const { reports } = await import("./reports.ts");
const app = appWithViewer("/reports", reports, () => viewer);

const report = (targetType: string, targetId = ID) =>
	app.request(
		"/reports",
		jsonInit("POST", { reason: "spam", targetId, targetType })
	);

async function refusal(targetType: string, targetId?: string) {
	const response = await report(targetType, targetId);
	return { body: await response.json(), status: response.status };
}

const NOT_FOUND = { body: { error: "Not found" }, status: 404 };

const savePost = (fields: Doc = {}) =>
	posts.splice(0, posts.length, {
		_id: ID,
		authorId: "ada",
		body: "Words",
		deletedAt: null,
		ownerPublic: true,
		status: "published",
		type: "discussion",
		...fields,
	});

beforeEach(() => {
	reported.splice(0);
	items.splice(0);
	savePost();
});

describe("reporting a post", () => {
	it("is taken while the person can open it", async () => {
		expect((await report("post")).status).toBe(201);
		expect(reported).toHaveLength(1);
	});

	it("gets one answer for every post they cannot open", async () => {
		expect(await refusal("post", MISSING_ID)).toEqual(NOT_FOUND);
		expect(await refusal("post", "no-id")).toEqual(NOT_FOUND);
		for (const fields of [
			{ status: "hidden" },
			{ body: "", deletedAt: new Date() },
			{ ownerPublic: false },
		]) {
			savePost(fields);
			expect(await refusal("post")).toEqual(NOT_FOUND);
		}
		expect(reported).toHaveLength(0);
	});

	it("takes a reply of a private member, which is public in its thread", async () => {
		savePost({ ownerPublic: false, type: "reply" });
		expect((await report("reply")).status).toBe(201);
	});
});

describe("reporting a story or a listing", () => {
	for (const kind of ["news", "entry"]) {
		it(`is taken only for a published one (${kind})`, async () => {
			expect(await refusal(kind)).toEqual(NOT_FOUND);
			expect(await refusal(kind, "story-1")).toEqual(NOT_FOUND);
			items.push({ _id: ID, status: "draft" });
			expect(await refusal(kind)).toEqual(NOT_FOUND);
			expect(reported).toHaveLength(0);

			items.splice(0, 1, { _id: ID, status: "published" });
			expect((await report(kind)).status).toBe(201);
			expect(reported[0]).toMatchObject({ targetId: ID, targetType: kind });
		});
	}
});
