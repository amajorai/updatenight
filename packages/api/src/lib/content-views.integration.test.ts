import {
	afterAll,
	afterEach,
	beforeAll,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import mongoose from "mongoose";
import type { AppEnv } from "../types.ts";

// Views of community posts and news stories against a real database, as
// public-writes.integration.test.ts does for entries.
const uri = process.env.PUBLIC_WRITE_TEST_MONGO_URL;
process.env.DATABASE_URL = uri
	? `${uri}content_views_${crypto.randomUUID().replaceAll("-", "")}`
	: "mongodb://127.0.0.1:1/unused";
process.env.BETTER_AUTH_SECRET ??=
	"test-only-secret-long-enough-for-public-fixture";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
const { CommunityPost, ContentView, News, connectMongo } = await import(
	"@updatenight/db"
);
const { recordContentView } = await import("./content-views");
const { contentViewHandler } = await import("../routes/content-view-route");
const { Hono } = await import("hono");
const integration = uri ? test : test.skip;

beforeAll(async () => {
	if (uri) {
		await connectMongo();
		await Promise.all([CommunityPost.init(), ContentView.init(), News.init()]);
	}
}, 30_000);
afterEach(() => {
	setSystemTime();
});
afterAll(async () => {
	if (uri) {
		await mongoose.connection.dropDatabase();
		await mongoose.disconnect();
	}
});

const AUTHOR = "author-user";
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) Firefox/145.0";

function post(fields: Record<string, unknown> = {}) {
	return CommunityPost.create({
		authorHandle: "ada",
		authorId: AUTHOR,
		authorName: "Ada",
		body: "Shipped the stats page",
		type: "build-update",
		...fields,
	});
}

function story(fields: Record<string, unknown> = {}) {
	return News.create({
		title: "A story",
		summary: "What happened",
		sourceUrl: "https://example.com/story",
		sourceName: "Example",
		postedAt: new Date(),
		ingestedAt: new Date(),
		status: "published",
		...fields,
	});
}

interface Counters {
	uniqueViewCount: number;
	viewCount: number;
}
const counters = async (kind: "post" | "news", id: string) =>
	(kind === "post"
		? await CommunityPost.findById(id)
				.select("viewCount uniqueViewCount")
				.lean()
		: await News.findById(id)
				.select("viewCount uniqueViewCount")
				.lean()) as unknown as Counters;

integration(
	"a post counts one view per viewer per day, unique viewers once, and never its author",
	async () => {
		const id = String((await post())._id);
		const refreshes = await Promise.all(
			Array.from({ length: 20 }, () =>
				recordContentView("post", id, "viewer-a", "user-a")
			)
		);
		expect(new Set(refreshes)).toEqual(new Set(["counted"]));
		expect(await ContentView.countDocuments({ targetId: id })).toBe(1);
		expect(await counters("post", id)).toMatchObject({
			uniqueViewCount: 1,
			viewCount: 1,
		});

		expect(await recordContentView("post", id, "viewer-b")).toBe("counted");
		expect(await counters("post", id)).toMatchObject({
			uniqueViewCount: 2,
			viewCount: 2,
		});

		// The author opening their own post is no view.
		expect(await recordContentView("post", id, "author-hash", AUTHOR)).toBe(
			"own"
		);

		// The next day the same viewer counts again, but not as a new one.
		setSystemTime(new Date(Date.now() + 86_400_000));
		expect(await recordContentView("post", id, "viewer-a", "user-a")).toBe(
			"counted"
		);
		expect(await counters("post", id)).toMatchObject({
			uniqueViewCount: 2,
			viewCount: 3,
		});
		const stored = await ContentView.find({ targetId: id }).lean();
		expect(stored).toHaveLength(3);
		expect(stored.every((view) => view.kind === "post")).toBe(true);
		expect(stored.some((view) => view.userId === AUTHOR)).toBe(false);
	},
	30_000
);

integration(
	"hidden, deleted and private posts and draft stories are not counted",
	async () => {
		const hidden = String((await post({ status: "hidden" }))._id);
		const deleted = String((await post({ deletedAt: new Date() }))._id);
		const privateOwner = String((await post({ ownerPublic: false }))._id);
		const draft = String((await story({ status: "draft" }))._id);
		const missing = new mongoose.Types.ObjectId().toString();
		for (const id of [hidden, deleted, privateOwner, missing]) {
			expect(await recordContentView("post", id, "viewer-c")).toBe(
				"unavailable"
			);
		}
		for (const id of [draft, missing]) {
			expect(await recordContentView("news", id, "viewer-c")).toBe(
				"unavailable"
			);
		}
		expect(
			await ContentView.countDocuments({
				targetId: { $in: [hidden, deleted, privateOwner, draft, missing] },
			})
		).toBe(0);
		// A reply of a private owner opens like any reply, so it counts.
		const reply = String(
			(await post({ ownerPublic: false, type: "reply" }))._id
		);
		expect(await recordContentView("post", reply, "viewer-c")).toBe("counted");
		await expect(
			recordContentView("post", "not-an-id", "viewer-c")
		).rejects.toThrow();
	},
	30_000
);

integration(
	"a story counts like a post, and a post and a story never share a view",
	async () => {
		const storyId = String((await story())._id);
		expect(await recordContentView("news", storyId, "viewer-d")).toBe(
			"counted"
		);
		expect(await recordContentView("news", storyId, "viewer-d")).toBe(
			"counted"
		);
		expect(await recordContentView("news", storyId, "viewer-e")).toBe(
			"counted"
		);
		expect(await counters("news", storyId)).toMatchObject({
			uniqueViewCount: 2,
			viewCount: 2,
		});
		expect(await ContentView.countDocuments({ kind: "news" })).toBe(2);
	},
	30_000
);

integration(
	"the view routes answer ok, 404 for what may not be counted, and do not count the author",
	async () => {
		const app = new Hono<AppEnv>();
		app.use("*", async (c, next) => {
			const id = c.req.header("x-test-user");
			c.set("user", id ? { email: "a@example.com", id, role: "user" } : null);
			await next();
		});
		app.post("/posts/:postId/view", contentViewHandler("post", "postId"));
		app.post("/news/:id/view", contentViewHandler("news", "id"));
		const send = (path: string, headers: Record<string, string> = {}) =>
			app.request(path, {
				method: "POST",
				headers: { "user-agent": BROWSER, ...headers },
			});

		const postId = String((await post())._id);
		const storyId = String((await story())._id);
		const draftId = String((await story({ status: "draft" }))._id);

		const visitor = await send(`/posts/${postId}/view`, {
			"x-forwarded-for": "203.0.113.7",
		});
		expect(visitor.status).toBe(200);
		expect(await visitor.json()).toEqual({ counted: true, ok: true });
		const author = await send(`/posts/${postId}/view`, {
			"x-test-user": AUTHOR,
		});
		expect(await author.json()).toEqual({ counted: false, ok: true });
		expect(await counters("post", postId)).toMatchObject({
			viewCount: 1,
		});

		// A bot gets the same answer, and is not counted.
		const bot = await send(`/posts/${postId}/view`, {
			"user-agent": "Googlebot/2.1",
			"x-forwarded-for": "203.0.113.8",
		});
		expect(await bot.json()).toEqual({ counted: false, ok: true });
		expect(await counters("post", postId)).toMatchObject({ viewCount: 1 });

		expect((await send(`/news/${storyId}/view`)).status).toBe(200);
		expect((await send(`/news/${draftId}/view`)).status).toBe(404);
		expect((await send("/news/not-an-id/view")).status).toBe(404);
		expect((await send("/posts/123/view")).status).toBe(404);
	},
	30_000
);
