import { afterAll, beforeAll, expect, test } from "bun:test";
import mongoose from "mongoose";

// Insights from the visit to the page's numbers against a real database, as
// content-views.integration.test.ts does for views.
const uri = process.env.PUBLIC_WRITE_TEST_MONGO_URL;
process.env.DATABASE_URL = uri
	? `${uri}insights_${crypto.randomUUID().replaceAll("-", "")}`
	: "mongodb://127.0.0.1:1/unused";
process.env.BETTER_AUTH_SECRET ??=
	"test-only-secret-long-enough-for-public-fixture";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
const {
	BuilderProfile,
	CommunityPost,
	connectMongo,
	ContentView,
	FeedSignal,
	Follow,
} = await import("@updatenight/db");
const { UserInsightDay } = await import(
	"@updatenight/db/models/user-insight-day.model"
);
const { countPostLike, recordInsightVisit } = await import("./insight-visits");
const { rollUpInsights } = await import("./insight-rollup");
const { findInsightPerson, loadAccountInsights } = await import(
	"./account-insights-data"
);
const { loadInsightPosts } = await import("./account-insights-posts");
const integration = uri ? test : test.skip;

const DAY_MS = 86_400_000;
const OWNER = "ada-user";

beforeAll(async () => {
	if (uri) {
		await connectMongo();
		await Promise.all([
			BuilderProfile.init(),
			ContentView.init(),
			UserInsightDay.init(),
		]);
	}
});
afterAll(async () => {
	if (uri) {
		await mongoose.connection.dropDatabase();
		await mongoose.disconnect();
	}
});

integration("counts visits once, also after the day is done", async () => {
	const now = Date.now();
	await BuilderProfile.create([
		{
			displayName: "Ada",
			handle: "ada",
			userId: OWNER,
			websiteUrl: "https://example.com",
		},
		{
			displayName: "Hidden",
			handle: "hidden",
			isPublic: false,
			userId: "hidden-user",
			websiteUrl: "https://example.com",
		},
	]);
	const post = await CommunityPost.create({
		authorHandle: "ada",
		authorId: OWNER,
		authorName: "Ada",
		body: "Shipped (v2) today",
		type: "build-update",
		viewCount: 6,
	});
	const id = String(post._id);
	await CommunityPost.create({
		authorHandle: "bob",
		authorId: "bob-user",
		authorName: "Bob",
		body: "Nice",
		replyToId: id,
		rootId: id,
		type: "reply",
	});
	const visitor = (name: string) => ({ identity: name, userId: null });

	const open = { id, kind: "post", source: "feed" } as const;
	expect(await recordInsightVisit(open, visitor("a"))).toBe(true);
	expect(await recordInsightVisit(open, visitor("a"))).toBe(false);
	expect(
		await recordInsightVisit(open, { identity: "own", userId: OWNER })
	).toBe(false);

	const profile = { handle: "Ada", kind: "profile", source: "search" } as const;
	expect(await recordInsightVisit(profile, visitor("a"))).toBe(true);
	expect(await recordInsightVisit(profile, visitor("a"))).toBe(false);
	expect(
		await recordInsightVisit({ ...profile, handle: "hidden" }, visitor("a"))
	).toBe(false);

	const link = { handle: "ada", kind: "link" } as const;
	expect(await recordInsightVisit(link, visitor("a"))).toBe(true);
	expect(await recordInsightVisit(link, visitor("a"))).toBe(false);

	const like = { postId: id, userId: "bob-user" };
	expect(await countPostLike(like)).toBe(true);
	expect(await countPostLike(like)).toBe(false);
	expect(await countPostLike({ postId: id, userId: OWNER })).toBe(false);

	await ContentView.create(
		["a", "b", "c", "d", "bob"].map((name) => ({
			country: name === "d" ? "MY" : "SG",
			ipHash: name,
			kind: "post",
			targetId: post._id,
			userId: name === "bob" ? "bob-user" : null,
		}))
	);
	await FeedSignal.create([
		{
			action: "share",
			targetId: id,
			targetType: "post",
			userId: "bob-user",
		},
		{ action: "open", targetId: id, targetType: "post", userId: "cat-user" },
	]);
	await Follow.create({
		followerId: "bob-user",
		targetId: OWNER,
		targetKind: "person",
	});

	const person = await findInsightPerson({ userId: OWNER });
	if (!person) {
		throw new Error("no person");
	}
	const query = { range: "7", timeZone: "Asia/Singapore" } as const;
	const today = await loadAccountInsights(person, query);
	expect(today.totals).toMatchObject({
		followers: 1,
		interactions: 3,
		likes: 1,
		linkClicks: 1,
		postViews: 5,
		profileViews: 1,
		replies: 1,
		shares: 1,
		viewers: 5,
		views: 6,
	});
	expect(today.audience).toEqual({ followers: 1, others: 4 });
	expect(today.sources).toMatchObject({ feed: 1, search: 1 });
	expect(today.countries).toEqual({
		followers: null,
		viewers: { others: 1, top: [{ code: "SG", count: 4 }] },
	});
	expect(today.hours?.reduce((sum, count) => sum + count, 0)).toBe(6);

	// A day later the day is done, and its numbers come from the record.
	const tomorrow = now + DAY_MS;
	await rollUpInsights(tomorrow);
	const again = await rollUpInsights(tomorrow);
	expect(again.days).toBeLessThanOrEqual(1);
	const later = await loadAccountInsights(person, query, tomorrow);
	expect(later.totals).toMatchObject({
		interactions: 3,
		linkClicks: 1,
		postViews: 5,
		profileViews: 1,
		viewers: 5,
	});
	const all = await loadAccountInsights(
		person,
		{ range: "all", timeZone: undefined },
		tomorrow
	);
	expect(all.totals.views).toBe(6);
	expect(all.days.length).toBeLessThan(5);

	const base = { page: 1, sort: "latest", type: "posts" } as const;
	const list = await loadInsightPosts(OWNER, { ...base, q: "(V2)" });
	expect(list.total).toBe(1);
	expect(list.items[0]).toMatchObject({ id, replies: 0, shares: 1, views: 6 });
	expect((await loadInsightPosts(OWNER, { ...base, q: ".*" })).total).toBe(0);
	expect((await loadInsightPosts("bob-user", { ...base, q: "" })).total).toBe(
		0
	);
});
