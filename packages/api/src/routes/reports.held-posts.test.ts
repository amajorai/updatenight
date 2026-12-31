import { beforeEach, describe, expect, it, mock } from "bun:test";
import { AUTO_CHECK_REPORTER } from "@updatenight/db/report-kinds";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	appWithViewer,
	jsonInit,
	roleGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";
import type { StoredPost } from "../lib/community-reply-groups.ts";

// What the automatic check holds: the post hides, the review shows it, and
// the admin shows it again or keeps it hidden.
const POST_ID = "66db0000000000000000bb01";
const REPLY_ID = "66db0000000000000000bb02";
const ANSWER_ID = "66db0000000000000000bb06";

const admin: Viewer = {
	email: "admin@example.test",
	id: "66db0000000000000000aaaa",
	role: "admin",
};
const posts: Doc[] = [];
const reports: Doc[] = [];
const checks: Doc[] = [];

mock.module("@updatenight/auth", () => ({ auth: {} }));
mock.module("../middleware/guards.ts", () => roleGuards(() => admin));
mock.module("@updatenight/db", () => ({
	AuditLog: memoryModel([]),
	BuilderProfile: memoryModel([]),
	CommunityPost: memoryModel(posts),
	Entry: memoryModel([]),
	News: memoryModel([]),
	PostCheck: memoryModel(checks),
	Report: memoryModel(reports, { createdAt: new Date() }),
	TodoItem: memoryModel([]),
}));

const { admin: adminRoutes } = await import("./admin.ts");
const { postCheckStore } = await import("../lib/post-check/store.ts");
const { heldForAuthor, heldPostsOf } = await import("../lib/held-posts.ts");
const app = appWithViewer("/admin", adminRoutes, () => admin);

const row = (id: string, more: Doc = {}): Doc => ({
	_id: id,
	authorHandle: "ada",
	authorId: "ada",
	authorName: "Ada",
	body: "Win a phone",
	deletedAt: null,
	ownerPublic: true,
	replyCount: 0,
	replyToId: null,
	status: "published",
	tags: [],
	updatedAt: new Date(),
	...more,
});
const holdReply = (body = "Win a phone") =>
	postCheckStore.hold(
		{ alts: [], body, id: REPLY_ID, tags: [] },
		{ hold: true, reason: "spam", why: "A fake giveaway." }
	);
const act = (action: "dismiss" | "resolve") =>
	app.request(
		"/admin/reports/resolve",
		jsonInit("POST", { action, targetId: REPLY_ID, targetType: "post" })
	);
const reply = () => posts.find((post) => post._id === REPLY_ID);
const parent = () => posts.find((post) => post._id === POST_ID);

beforeEach(() => {
	reports.splice(0);
	checks.splice(0);
	posts.splice(
		0,
		posts.length,
		row(POST_ID, { body: "My launch", replyCount: 1 }),
		row(REPLY_ID, { replyToId: POST_ID })
	);
});

describe("a post held by the automatic check", () => {
	it("hides, and waits in the review with the reason", async () => {
		expect(await holdReply()).toBe(true);
		expect(reply()?.status).toBe("hidden");
		expect(parent()?.replyCount).toBe(0);
		const list = await app.request("/admin/reports?status=open");
		expect(await list.json()).toMatchObject([
			{
				held: true,
				notes: [{ note: "A fake giveaway.", reason: "spam" }],
				preview: { body: "Win a phone", status: "hidden" },
				targetId: REPLY_ID,
			},
		]);
	});

	it("is named as the reply it is, and says when its author deleted it", async () => {
		await holdReply();
		const preview = async () => {
			const list = await app.request("/admin/reports?status=open");
			const [group] = (await list.json()) as { preview: Doc }[];
			return group?.preview;
		};
		(reply() as Doc).type = "reply";
		expect(await preview()).toMatchObject({ reply: true, status: "hidden" });
		expect(await preview()).not.toHaveProperty("deleted");
		Object.assign(reply() as Doc, { body: "", deletedAt: new Date() });
		expect(await preview()).toMatchObject({ deleted: true, reply: true });
	});

	it("comes first again, with the new time, when it is held once more", async () => {
		const day = (n: number) => new Date(Date.UTC(2026, 5, n));
		reports.push(
			{
				_id: "old",
				createdAt: day(1),
				reason: "spam",
				reporterId: AUTO_CHECK_REPORTER,
				status: "open",
				targetId: REPLY_ID,
				targetType: "post",
				updatedAt: day(9),
			},
			{
				_id: "newer",
				createdAt: day(5),
				reason: "spam",
				reporterId: "cy",
				status: "open",
				targetId: POST_ID,
				targetType: "post",
				updatedAt: day(5),
			}
		);
		const list = await app.request("/admin/reports?status=open");
		expect(await list.json()).toMatchObject([
			{
				firstReportedAt: day(1).toISOString(),
				lastReportedAt: day(9).toISOString(),
				targetId: REPLY_ID,
			},
			{ lastReportedAt: day(5).toISOString(), targetId: POST_ID },
		]);
	});

	it("shows again when the admin dismisses the report", async () => {
		await holdReply();
		expect((await act("dismiss")).status).toBe(200);
		expect(reply()?.status).toBe("published");
		expect(parent()?.replyCount).toBe(1);
		expect(reports[0]?.status).toBe("dismissed");
	});

	it("stays hidden when the admin resolves the report", async () => {
		await holdReply();
		expect((await act("resolve")).status).toBe(200);
		expect(reply()?.status).toBe("hidden");
		expect(parent()?.replyCount).toBe(0);
	});

	it("leaves every count above it with the replies under it, and comes back", async () => {
		// My launch > "Nice" > the held reply > two answers, one of them deeper.
		posts.push(
			row(ANSWER_ID, { body: "Nice", replyCount: 3, replyToId: POST_ID })
		);
		Object.assign(parent() as Doc, { replyCount: 4 });
		Object.assign(reply() as Doc, { replyCount: 2, replyToId: ANSWER_ID });
		const counts = () =>
			[POST_ID, ANSWER_ID, REPLY_ID].map(
				(id) => posts.find((post) => post._id === id)?.replyCount
			);
		await holdReply();
		expect(counts()).toEqual([1, 0, 2]);
		await act("dismiss");
		expect(counts()).toEqual([4, 3, 2]);
	});

	it("is left alone when its words changed meanwhile", async () => {
		expect(await holdReply("Older words")).toBe(false);
		expect(reply()?.status).toBe("published");
		expect(reports[0]?.status).toBe("dismissed");
	});

	it("is left alone when a tag or a photo's description changed", async () => {
		for (const change of [
			{ tags: ["launch"] },
			{ attachments: [{ alt: "A desk" }] },
		]) {
			Object.assign(reply() as Doc, { attachments: [], tags: [] }, change);
			expect(await holdReply()).toBe(false);
			expect(reply()?.status).toBe("published");
		}
		Object.assign(reply() as Doc, { attachments: [], tags: [] });
		expect(await holdReply()).toBe(true);
	});

	it("does not come back when only a member reported a hidden post", async () => {
		(reply() as Doc).status = "hidden";
		reports.push({
			_id: "report",
			createdAt: new Date(),
			reason: "spam",
			reporterId: "cy",
			status: "open",
			targetId: REPLY_ID,
			targetType: "post",
		});
		await act("dismiss");
		expect(reply()?.status).toBe("hidden");
	});
});

describe("the author of a held post", () => {
	const mine = () => reply() as unknown as StoredPost;
	const held = { _id: REPLY_ID, held: { reason: "spam" } };

	it("gets it with the reason, and nobody else does", async () => {
		await holdReply();
		expect(await heldForAuthor(mine(), "ada")).toMatchObject(held);
		expect(await heldForAuthor(mine(), "cy")).toBeNull();
		expect(await heldForAuthor(mine())).toBeNull();
		expect(await heldPostsOf("ada")).toMatchObject([held]);
		expect(await heldPostsOf("cy")).toEqual([]);
	});

	it("does not get it once an admin decided", async () => {
		await holdReply();
		await act("resolve");
		expect(await heldForAuthor(mine(), "ada")).toBeNull();
		expect(await heldPostsOf("ada")).toEqual([]);
	});

	it("does not get one that is deleted, or hidden for another reason", async () => {
		await holdReply();
		(reply() as Doc).deletedAt = new Date();
		expect(await heldForAuthor(mine(), "ada")).toBeNull();
		Object.assign(parent() as Doc, { status: "hidden" });
		expect(await heldPostsOf("ada")).toEqual([]);
	});
});

describe("the posts the check reads", () => {
	it("are public, shown and new or changed", async () => {
		posts.push(
			row("66db0000000000000000bb03", { ownerPublic: false }),
			row("66db0000000000000000bb04", { status: "hidden" }),
			row("66db0000000000000000bb05", { updatedAt: new Date(0) })
		);
		const found = await postCheckStore.recentPosts(
			new Date(Date.now() - 60_000)
		);
		expect(found.map(({ id }) => id).sort()).toEqual([POST_ID, REPLY_ID]);
		const check = { postId: POST_ID, textHash: "h", tries: 0 };
		await postCheckStore.save({ ...check, result: "ok" });
		await postCheckStore.save({ ...check, result: "held" });
		expect(await postCheckStore.checksOf([POST_ID, REPLY_ID])).toEqual([
			{ ...check, result: "held" },
		]);
	});
});
