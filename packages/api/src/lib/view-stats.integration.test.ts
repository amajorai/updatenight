import { afterAll, beforeAll, expect, setSystemTime, test } from "bun:test";
import mongoose from "mongoose";
import type { AppEnv } from "../types.ts";

// The numbers of the admin Stats page from seeded views of every kind, on a
// real database.
const uri = process.env.PUBLIC_WRITE_TEST_MONGO_URL;
process.env.DATABASE_URL = uri
	? `${uri}view_stats_${crypto.randomUUID().replaceAll("-", "")}`
	: "mongodb://127.0.0.1:1/unused";
process.env.BETTER_AUTH_SECRET ??=
	"test-only-secret-long-enough-for-public-fixture";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
const { CommunityPost, ContentView, Entry, News, View, connectMongo } =
	await import("@updatenight/db");
const { statsWindow, viewStats } = await import("./view-stats");
const { adminStats } = await import("../routes/admin-stats");
const { Hono } = await import("hono");
const integration = uri ? test : test.skip;

// Noon of 12 December in Singapore.
const NOW = Date.UTC(2026, 11, 12, 4, 0);
const DAY = 86_400_000;
const { from } = statsWindow(7, NOW);
// A minute into day `index` of the 7 day range, 0 being its first day.
const at = (index: number) => new Date(from.getTime() + index * DAY + 60_000);
const ids = {
	alpha: new mongoose.Types.ObjectId(),
	beta: new mongoose.Types.ObjectId(),
	gone: new mongoose.Types.ObjectId(),
	post: new mongoose.Types.ObjectId(),
	story: new mongoose.Types.ObjectId(),
};

beforeAll(async () => {
	if (!uri) {
		return;
	}
	await connectMongo();
	await Promise.all([
		CommunityPost.init(),
		ContentView.init(),
		Entry.init(),
		News.init(),
		View.init(),
	]);
	await Entry.create([
		{
			_id: ids.alpha,
			kind: "tool",
			slug: "alpha",
			name: "Alpha",
			homepageUrl: "https://example.com/alpha",
			status: "published",
			viewCount: 40,
		},
		{
			_id: ids.beta,
			kind: "tool",
			slug: "beta",
			name: "Beta",
			homepageUrl: "https://example.com/beta",
			status: "published",
			viewCount: 9,
		},
	]);
	await CommunityPost.create({
		_id: ids.post,
		authorHandle: "ada",
		authorId: "author-user",
		authorName: "Ada",
		body: "Shipped   the\nstats page",
		type: "build-update",
		viewCount: 12,
	});
	await News.create({
		_id: ids.story,
		title: "A story",
		summary: "What happened",
		sourceUrl: "https://example.com/story",
		sourceName: "Example",
		postedAt: new Date(NOW),
		ingestedAt: new Date(NOW),
		status: "published",
		viewCount: 3,
	});
	const entryView = (entryId: unknown, ipHash: string, createdAt: Date) => ({
		entryId,
		ipHash,
		createdAt,
		updatedAt: createdAt,
	});
	await View.collection.insertMany([
		entryView(ids.alpha, "a", at(6)),
		entryView(ids.alpha, "a", at(6)),
		entryView(ids.alpha, "b", at(6)),
		entryView(ids.alpha, "a", at(5)),
		entryView(ids.beta, "c", at(6)),
		// The day before the 7 day range.
		entryView(ids.beta, "z", at(-1)),
		// An entry that is gone counts, but has no row in the top list.
		entryView(ids.gone, "f", at(6)),
	]);
	const contentView = (
		kind: string,
		targetId: unknown,
		ipHash: string,
		createdAt: Date
	) => ({
		kind,
		targetId,
		ipHash,
		userId: null,
		createdAt,
		updatedAt: createdAt,
	});
	await ContentView.collection.insertMany([
		contentView("post", ids.post, "a", at(6)),
		contentView("post", ids.post, "d", at(6)),
		contentView("post", ids.post, "d", at(0)),
		contentView("news", ids.story, "e", at(3)),
	]);
});
afterAll(async () => {
	setSystemTime();
	if (uri) {
		await mongoose.connection.dropDatabase();
		await mongoose.disconnect();
	}
});

const zero = { entry: 0, news: 0, post: 0, uniqueViewers: 0, views: 0 };

integration(
	"the last 7 days count views and unique viewers per kind and per Singapore day",
	async () => {
		const stats = await viewStats(7, NOW);
		expect(stats.days).toBe(7);
		expect(stats.timeZone).toBe("Asia/Singapore");
		expect(stats.from).toBe("2026-12-05T16:00:00.000Z");
		expect(stats.totals).toEqual({
			byKind: {
				entry: { uniqueViewers: 4, views: 6 },
				news: { uniqueViewers: 1, views: 1 },
				post: { uniqueViewers: 2, views: 3 },
			},
			uniqueViewers: 6,
			views: 10,
		});
		expect(stats.daily).toEqual([
			{ ...zero, date: "2026-12-06", post: 1, uniqueViewers: 1, views: 1 },
			{ ...zero, date: "2026-12-07" },
			{ ...zero, date: "2026-12-08" },
			{ ...zero, date: "2026-12-09", news: 1, uniqueViewers: 1, views: 1 },
			{ ...zero, date: "2026-12-10" },
			{ ...zero, date: "2026-12-11", entry: 1, uniqueViewers: 1, views: 1 },
			{
				date: "2026-12-12",
				entry: 5,
				news: 0,
				post: 2,
				uniqueViewers: 5,
				views: 7,
			},
		]);
		expect(stats.top).toEqual({
			entry: [
				{
					allTimeViews: 40,
					id: String(ids.alpha),
					path: "/tools/alpha",
					title: "Alpha",
					uniqueViewers: 2,
					views: 4,
				},
				{
					allTimeViews: 9,
					id: String(ids.beta),
					path: "/tools/beta",
					title: "Beta",
					uniqueViewers: 1,
					views: 1,
				},
			],
			news: [
				{
					allTimeViews: 3,
					id: String(ids.story),
					path: `/news/${ids.story}`,
					title: "A story",
					uniqueViewers: 1,
					views: 1,
				},
			],
			post: [
				{
					allTimeViews: 12,
					id: String(ids.post),
					path: `/posts/${ids.post}`,
					title: "Shipped the stats page",
					uniqueViewers: 2,
					views: 3,
				},
			],
		});
	},
	30_000
);

integration(
	"the last 30 days take in the older view, and a deleted post leaves the top list",
	async () => {
		const stats = await viewStats(30, NOW);
		expect(stats.daily).toHaveLength(30);
		expect(stats.daily[0]?.date).toBe("2026-11-13");
		expect(stats.daily.at(-1)?.date).toBe("2026-12-12");
		expect(stats.daily.find((day) => day.date === "2026-12-05")).toEqual({
			...zero,
			date: "2026-12-05",
			entry: 1,
			uniqueViewers: 1,
			views: 1,
		});
		expect(stats.totals.byKind.entry).toEqual({ uniqueViewers: 5, views: 7 });
		expect(stats.totals).toMatchObject({ uniqueViewers: 7, views: 11 });
		expect(stats.top.entry.find((item) => item.title === "Beta")).toMatchObject(
			{ uniqueViewers: 2, views: 2 }
		);

		await CommunityPost.updateOne(
			{ _id: ids.post },
			{ $set: { deletedAt: new Date(NOW) } }
		);
		const after = await viewStats(30, NOW);
		expect(after.top.post).toEqual([]);
		expect(after.totals.byKind.post).toEqual({ uniqueViewers: 2, views: 3 });
		await CommunityPost.updateOne(
			{ _id: ids.post },
			{ $set: { deletedAt: null } }
		);
	},
	30_000
);

integration(
	"GET /stats answers staff with the numbers and refuses everyone else",
	async () => {
		setSystemTime(new Date(NOW));
		const app = new Hono<AppEnv>();
		app.use("*", async (c, next) => {
			const role = c.req.header("x-test-role");
			c.set(
				"user",
				role ? { email: "staff@example.com", id: "u1", role } : null
			);
			c.set("twoStepCheck", async () => null);
			await next();
		});
		app.route("/", adminStats);
		const get = (path: string, role?: string) =>
			app.request(path, { headers: role ? { "x-test-role": role } : {} });

		expect((await get("/stats")).status).toBe(401);
		expect((await get("/stats", "user")).status).toBe(403);
		expect((await get("/stats", "editor")).status).toBe(403);

		const response = await get("/stats?days=7", "admin");
		expect(response.status).toBe(200);
		const body = (await response.json()) as Awaited<
			ReturnType<typeof viewStats>
		>;
		expect(body.totals.views).toBe(10);
		expect(body.daily).toHaveLength(7);
		expect(body.top.post[0]?.views).toBe(3);
		const wide = (await (await get("/stats?days=90", "admin")).json()) as {
			daily: unknown[];
			totals: { views: number };
		};
		expect(wide.daily).toHaveLength(90);
		expect(wide.totals.views).toBe(11);
	},
	30_000
);
