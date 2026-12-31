import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import { matchesFilter } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	appWithViewer,
	jsonInit,
	roleGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";

// Reports filed by signed-in people and the admin review of them. The
// database is an in-memory stand-in; the guards sign in the viewer below.
const POST_ID = "66db00000000000000000001";
const OTHER_POST_ID = "66db00000000000000000002";
const REPLY_ID = "66db00000000000000000003";
const STORY_ID = "66db00000000000000000004";

type Doc = Record<string, unknown>;

let viewer: Viewer = null;
let reports: Doc[] = [];
const posts: Doc[] = [];
let recentReports = 0;
let clock = 0;

const matches = (doc: Doc, filter: Doc) => matchesFilter(doc, filter);

function apply(doc: Doc, update: Doc) {
	Object.assign(doc, update.$set ?? {});
	for (const key of Object.keys((update.$unset as Doc | undefined) ?? {})) {
		delete doc[key];
	}
}

const Report = {
	countDocuments: mock(async (_filter: Doc) => recentReports),
	distinct: mock(async (field: string, filter: Doc) =>
		reports.filter((doc) => matches(doc, filter)).map((doc) => doc[field])
	),
	find: mock((filter: Doc) =>
		fakeQuery(() =>
			reports
				.filter((doc) => matches(doc, filter))
				.sort(
					(a, b) =>
						(b.createdAt as Date).getTime() - (a.createdAt as Date).getTime()
				)
		)
	),
	findOne: mock((filter: Doc) =>
		fakeQuery(() => reports.find((doc) => matches(doc, filter)) ?? null)
	),
	updateMany: mock((filter: Doc, update: Doc) => {
		const hits = reports.filter((doc) => matches(doc, filter));
		for (const doc of hits) {
			apply(doc, update);
		}
		return Promise.resolve({
			matchedCount: hits.length,
			modifiedCount: hits.length,
		});
	}),
	updateOne: mock((filter: Doc, update: Doc, options?: Doc) => {
		const found = reports.find((doc) => matches(doc, filter));
		if (found) {
			apply(found, update);
			return Promise.resolve({ matchedCount: 1, upsertedCount: 0 });
		}
		if (!options?.upsert) {
			return Promise.resolve({ matchedCount: 0, upsertedCount: 0 });
		}
		clock += 1;
		const created: Doc = {
			...filter,
			...(update.$setOnInsert as Doc),
			createdAt: new Date(Date.UTC(2026, 11, 1, 0, clock)),
		};
		apply(created, update);
		reports.push(created);
		return Promise.resolve({ matchedCount: 0, upsertedCount: 1 });
	}),
};

// Posts and replies alike: a reply is a post that names its parent.
const postModel = memoryModel(posts);
const CommunityPost = {
	exists: mock(postModel.exists),
	find: mock(postModel.find),
	findById: mock(postModel.findById),
	findOneAndUpdate: mock(postModel.findOneAndUpdate),
	updateOne: mock(postModel.updateOne),
};

const AuditLog = { create: mock(async (entry: Doc) => entry) };

mock.module("@updatenight/auth", () => ({ auth: {} }));
mock.module("../middleware/guards.ts", () => roleGuards(() => viewer));
mock.module("@updatenight/db", () => ({
	AuditLog,
	CommunityPost,
	Entry: { find: () => fakeQuery([]) },
	News: { exists: async () => true, find: () => fakeQuery([]) },
	Report,
}));

const { reports: reportRoutes } = await import("./reports.ts");
const { admin } = await import("./admin.ts");
const { reportedPostIds } = await import("../lib/reported-posts.ts");

const app = appWithViewer("/reports", reportRoutes, () => viewer);
app.route("/admin", admin);

const member = (id: string): Viewer => ({
	id,
	email: `${id}@example.test`,
	role: "user",
});
const adminUser: Viewer = {
	id: "66db0000000000000000aaaa",
	email: "admin@example.test",
	role: "admin",
};

const report = (body: unknown) =>
	app.request("/reports", jsonInit("POST", body));

beforeEach(() => {
	viewer = member("user-1");
	reports = [];
	recentReports = 0;
	clock = 0;
	posts.splice(
		0,
		posts.length,
		{
			_id: POST_ID,
			authorHandle: "ada-builds",
			authorName: "Ada",
			body: "x".repeat(400),
			deletedAt: null,
			replyCount: 1,
			replyToId: null,
			status: "published",
			type: "discussion",
		},
		{
			_id: REPLY_ID,
			authorHandle: "bob",
			authorName: "Bob",
			body: "rude reply",
			deletedAt: null,
			replyCount: 0,
			replyToId: POST_ID,
			rootId: POST_ID,
			status: "published",
			type: "reply",
		},
		{
			_id: OTHER_POST_ID,
			authorHandle: "cy",
			authorName: "Cy",
			body: "other",
			deletedAt: null,
			replyCount: 0,
			replyToId: null,
			status: "published",
			type: "discussion",
		}
	);
	for (const fn of [
		...Object.values(Report),
		...Object.values(CommunityPost),
		AuditLog.create,
	]) {
		fn.mockClear();
	}
});

describe("POST /reports", () => {
	it("answers 401 to a visitor", async () => {
		viewer = null;
		const response = await report({
			targetType: "post",
			targetId: POST_ID,
			reason: "spam",
		});
		expect(response.status).toBe(401);
		expect(Report.updateOne).not.toHaveBeenCalled();
	});

	it("answers 400 for a reason it does not know", async () => {
		const response = await report({
			targetType: "post",
			targetId: POST_ID,
			reason: "boring",
		});
		expect(response.status).toBe(400);
		expect(Report.updateOne).not.toHaveBeenCalled();
	});

	it("takes a reply on its own id, since a reply is a post", async () => {
		const response = await report({
			targetType: "reply",
			targetId: REPLY_ID,
			reason: "harassment",
		});
		expect(response.status).toBe(201);
		expect(reports[0]).toMatchObject({
			targetId: REPLY_ID,
			targetType: "reply",
		});
	});

	it("answers 404 for a reply that does not exist", async () => {
		const response = await report({
			targetType: "reply",
			targetId: "66db0000000000000000fffe",
			reason: "harassment",
		});
		expect(response.status).toBe(404);
		expect(reports).toHaveLength(0);
	});

	it("stores a new report with a trimmed note and answers 201", async () => {
		const response = await report({
			targetType: "post",
			targetId: POST_ID,
			reason: "spam",
			note: "  buy my stuff  ",
		});
		expect(response.status).toBe(201);
		expect(await response.json()).toEqual({ ok: true });
		expect(reports).toHaveLength(1);
		expect(reports[0]).toMatchObject({
			reporterId: "user-1",
			targetType: "post",
			targetId: POST_ID,
			postId: POST_ID,
			reason: "spam",
			note: "buy my stuff",
			status: "open",
		});
	});

	it("updates the same person's report of the same target and answers 200", async () => {
		await report({
			targetType: "post",
			targetId: POST_ID,
			reason: "spam",
			note: "first",
		});
		const response = await report({
			targetType: "post",
			targetId: POST_ID,
			reason: "misleading",
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(reports).toHaveLength(1);
		expect(reports[0]?.reason).toBe("misleading");
		expect(reports[0]?.note).toBeUndefined();
	});

	it("opens a report again that an admin closed", async () => {
		const again = { reason: "spam", targetId: POST_ID, targetType: "post" };
		await report(again);
		const closed = { resolvedAt: new Date(), resolvedBy: "admin" };
		Object.assign(reports[0] ?? {}, closed, { status: "dismissed" });
		expect((await report(again)).status).toBe(200);
		expect(reports).toHaveLength(1);
		expect(reports[0]?.status).toBe("open");
		expect(Object.keys(reports[0] ?? {})).not.toContain("resolvedAt");
	});

	it("answers 404 for a post that does not exist", async () => {
		const response = await report({
			targetType: "post",
			targetId: "66db0000000000000000ffff",
			reason: "spam",
		});
		expect(response.status).toBe(404);
		expect(reports).toHaveLength(0);
	});

	it("answers 429 when the hourly budget is used up", async () => {
		recentReports = 30;
		const response = await report({
			targetType: "news",
			targetId: "story-1",
			reason: "misleading",
		});
		expect(response.status).toBe(429);
		expect(reports).toHaveLength(0);
	});

	it("does not count older reports that an admin closed this hour", async () => {
		const now = new Date();
		const lastWeek = new Date(now.getTime() - 7 * 86_400_000);
		const filed = (status: string, createdAt: Date) =>
			Array.from({ length: 30 }, () => ({
				createdAt,
				reporterId: "user-1",
				status,
				updatedAt: now,
			}));
		const answerWith = async (stored: Doc[]) => {
			Report.countDocuments.mockImplementationOnce(
				async (filter) => stored.filter((doc) => matches(doc, filter)).length
			);
			const response = await report({
				targetType: "post",
				targetId: POST_ID,
				reason: "spam",
			});
			return response.status;
		};

		// Filed this hour, or changed this hour by the person: these do count.
		expect(await answerWith(filed("dismissed", now))).toBe(429);
		expect(await answerWith(filed("open", lastWeek))).toBe(429);
		expect(await answerWith(filed("resolved", lastWeek))).toBe(201);
	});

	it("lists the posts a person reported for the feeds", async () => {
		await report({ targetType: "post", targetId: POST_ID, reason: "spam" });
		await report({ targetType: "news", targetId: STORY_ID, reason: "spam" });
		await report({ targetType: "reply", targetId: REPLY_ID, reason: "spam" });
		expect(await reportedPostIds("user-1")).toEqual([POST_ID, REPLY_ID]);
		expect(await reportedPostIds(null)).toEqual([]);
	});
});

describe("admin review", () => {
	async function fileReports() {
		await report({
			targetType: "post",
			targetId: POST_ID,
			reason: "spam",
			note: "ads",
		});
		viewer = member("user-2");
		await report({ targetType: "post", targetId: POST_ID, reason: "spam" });
		viewer = member("user-3");
		await report({ targetType: "post", targetId: POST_ID, reason: "hate" });
		await report({
			targetType: "reply",
			targetId: REPLY_ID,
			postId: POST_ID,
			reason: "harassment",
		});
		viewer = adminUser;
	}

	it("refuses people who are not admins on every review route", async () => {
		viewer = member("user-1");
		expect((await app.request("/admin/reports")).status).toBe(403);
		const resolve = await app.request(
			"/admin/reports/resolve",
			jsonInit("POST", {
				targetType: "post",
				targetId: POST_ID,
				action: "hide",
			})
		);
		expect(resolve.status).toBe(403);
		viewer = null;
		expect((await app.request("/admin/reports")).status).toBe(401);
		expect(Report.find).not.toHaveBeenCalled();
		expect(Report.updateMany).not.toHaveBeenCalled();
	});

	it("lists open reports grouped by target, newest first, with previews", async () => {
		await fileReports();
		const response = await app.request("/admin/reports");
		expect(response.status).toBe(200);
		const groups = (await response.json()) as Record<string, unknown>[];
		expect(groups).toHaveLength(2);
		expect(groups[0]).toMatchObject({
			targetType: "reply",
			targetId: REPLY_ID,
			postId: POST_ID,
			count: 1,
			reasons: { harassment: 1 },
			status: "open",
			preview: {
				authorHandle: "bob",
				authorName: "Bob",
				body: "rude reply",
				status: "published",
			},
		});
		expect(groups[1]).toMatchObject({
			targetType: "post",
			targetId: POST_ID,
			count: 3,
			reasons: { spam: 2, hate: 1 },
			notes: [{ note: "ads", reason: "spam" }],
			status: "open",
			preview: { authorHandle: "ada-builds", status: "published" },
		});
		const post = groups[1] as {
			firstReportedAt: string;
			lastReportedAt: string;
			preview: { body: string };
		};
		expect(post.preview.body).toHaveLength(280);
		expect(post.firstReportedAt < post.lastReportedAt).toBe(true);
		expect(Report.find).toHaveBeenCalledWith({ status: "open" });
	});

	it("rejects a status it does not know", async () => {
		viewer = adminUser;
		expect((await app.request("/admin/reports?status=gone")).status).toBe(400);
	});

	it("hides a reported post and resolves its open reports", async () => {
		await fileReports();
		const response = await app.request(
			"/admin/reports/resolve",
			jsonInit("POST", {
				targetType: "post",
				targetId: POST_ID,
				action: "hide",
			})
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true, hidden: true });
		expect(posts[0]?.status).toBe("hidden");
		const postReports = reports.filter((doc) => doc.targetType === "post");
		expect(postReports.map((doc) => doc.status)).toEqual([
			"resolved",
			"resolved",
			"resolved",
		]);
		expect(postReports[0]?.resolvedBy).toBe(adminUser?.id);
		expect(reports.find((doc) => doc.targetType === "reply")?.status).toBe(
			"open"
		);
		expect(AuditLog.create).toHaveBeenCalledTimes(1);
		expect(AuditLog.create.mock.calls[0]?.[0]).toMatchObject({
			action: "report.hide",
			targetId: `post:${POST_ID}`,
		});
		const resolved = await app.request("/admin/reports?status=resolved");
		expect(await resolved.json()).toMatchObject([
			{ targetType: "post", count: 3, status: "resolved" },
		]);
	});

	it("hides a reported reply and takes it off its parent's count", async () => {
		await fileReports();
		const response = await app.request(
			"/admin/reports/resolve",
			jsonInit("POST", {
				targetType: "reply",
				targetId: REPLY_ID,
				action: "hide",
			})
		);
		expect(await response.json()).toEqual({ ok: true, hidden: true });
		expect(posts[1]?.status).toBe("hidden");
		expect(posts[0]?.replyCount).toBe(0);

		// Hiding it again changes no count.
		const again = await app.request(
			"/admin/reports/resolve",
			jsonInit("POST", {
				targetType: "reply",
				targetId: REPLY_ID,
				action: "hide",
			})
		);
		expect(again.status).toBe(404);
		expect(posts[0]?.replyCount).toBe(0);
	});

	it("dismisses without hiding, and answers 404 when nothing is open", async () => {
		await fileReports();
		const dismiss = () =>
			app.request(
				"/admin/reports/resolve",
				jsonInit("POST", {
					targetType: "post",
					targetId: POST_ID,
					action: "dismiss",
				})
			);
		const first = await dismiss();
		expect(await first.json()).toEqual({ ok: true, hidden: false });
		expect(posts[0]?.status).toBe("published");
		expect(
			reports
				.filter((doc) => doc.targetType === "post")
				.every((doc) => doc.status === "dismissed")
		).toBe(true);
		expect((await dismiss()).status).toBe(404);
	});
});
