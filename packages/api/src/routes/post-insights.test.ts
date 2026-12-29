import { describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import { insightsOf, NO_COUNTS } from "../lib/post-insights.ts";
import { PublicWriteLimitError } from "../lib/public-writes.ts";
import type { AppEnv } from "../types.ts";
import { contentViewHandler } from "./content-view-route.ts";
import {
	createPostInsightsRoutes,
	type PostInsightsDeps,
} from "./post-insights.ts";

const HASH = /^[a-f\d]{64}$/;
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) Firefox/145.0";
const ID = "0123456789abcdef01234567";
const NOW = Date.parse("2026-12-30T12:00:00Z");
const POST = {
	_id: ID,
	authorId: "ada-user",
	createdAt: new Date(NOW - 7_200_000),
	likedBy: ["grace-user", "hidden-user"],
	type: "discussion",
	uniqueViewCount: 1,
	viewCount: 2,
};
const INSIGHTS = insightsOf({
	countedFrom: NOW - 86_400_000,
	earlier: [],
	now: NOW,
	own: NO_COUNTS,
	post: POST,
});
const ACTIVITY = {
	hidden: 1,
	items: [
		{
			followed: false,
			handle: "grace",
			name: "Grace",
			own: false,
			summary: "",
		},
	],
	likes: 2,
	limit: 30,
	page: 1,
	total: 1,
	views: 2,
};

function setup(
	user: { id: string } | null,
	overrides: Partial<PostInsightsDeps> = {}
) {
	const deps: PostInsightsDeps = {
		findPost: mock(async (id: string) => (id === ID ? POST : null)),
		loadActivity: mock(async () => ACTIVITY),
		loadInsights: mock(async () => INSIGHTS),
		recordVisit: mock(async () => true),
		...overrides,
	};
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set("user", user as AppEnv["Variables"]["user"]);
		c.set("session", null);
		await next();
	});
	app.route("/", createPostInsightsRoutes(deps));
	app.post("/posts/:postId/view", contentViewHandler("post", "postId"));
	return { app, deps };
}

describe("who may read a post's numbers and its likers", () => {
	const paths = [`/post-insights/${ID}`, `/post-insights/${ID}/activity`];

	it("lets the author read both, and no cache keep them", async () => {
		for (const path of paths) {
			const { app } = setup({ id: "ada-user" });
			const res = await app.request(path);
			expect(res.status).toBe(200);
			expect(res.headers.get("cache-control")).toBe("private, no-store");
		}
	});

	it("refuses a visitor, another member and an admin of the site", async () => {
		for (const path of paths) {
			for (const [user, status] of [
				[null, 401],
				[{ id: "reader" }, 403],
				[{ id: "boss", role: "admin" }, 403],
			] as const) {
				const { app, deps } = setup(user);
				const res = await app.request(path);
				expect(res.status).toBe(status);
				expect(Object.keys(await res.json())).toEqual(["error"]);
				expect(deps.loadInsights).not.toHaveBeenCalled();
				expect(deps.loadActivity).not.toHaveBeenCalled();
			}
		}
	});

	it("answers 404 for a post that is not there", async () => {
		const { app } = setup({ id: "ada-user" });
		const res = await app.request("/post-insights/ffffffffffffffffffffffff");
		expect(res.status).toBe(404);
	});

	it("takes a page number, and page 1 for anything else", async () => {
		const { app, deps } = setup({ id: "ada-user" });
		await app.request(`/post-insights/${ID}/activity?page=2`);
		expect(deps.loadActivity).toHaveBeenLastCalledWith(POST, "ada-user", 2);
		await app.request(`/post-insights/${ID}/activity?page=-4`);
		expect(deps.loadActivity).toHaveBeenLastCalledWith(POST, "ada-user", 1);
	});
});

describe("POST /post-insights/:id/profile-visit", () => {
	const path = `/post-insights/${ID}/profile-visit?handle=ada`;
	const visit = (app: Hono<AppEnv>, agent?: string) =>
		app.request(path, {
			headers: agent ? { "user-agent": agent } : {},
			method: "POST",
		});

	it("counts a visitor, and says nothing about who", async () => {
		const { app, deps } = setup(null);
		const res = await visit(app, BROWSER);
		expect(await res.json()).toEqual({ counted: true, ok: true });
		expect(deps.recordVisit).toHaveBeenCalledWith({
			handle: "ada",
			identity: expect.stringMatching(HASH),
			postId: ID,
			userId: undefined,
		});
	});

	it("does not count a bot or a request without a browser", async () => {
		const { app, deps } = setup(null);
		for (const agent of ["Googlebot/2.1", undefined]) {
			const res = await visit(app, agent);
			expect(await res.json()).toEqual({ counted: false, ok: true });
		}
		expect(deps.recordVisit).not.toHaveBeenCalled();
	});

	it("answers 429 over the budget", async () => {
		const { app } = setup(null, {
			recordVisit: mock(() =>
				Promise.reject(new PublicWriteLimitError("Too many"))
			),
		});
		expect((await visit(app, BROWSER)).status).toBe(429);
	});
});

describe("the view of a post", () => {
	it("is not counted for a bot", async () => {
		const { app } = setup(null);
		const res = await app.request(`/posts/${ID}/view`, {
			headers: { "user-agent": "Googlebot/2.1" },
			method: "POST",
		});
		expect(await res.json()).toEqual({ counted: false, ok: true });
	});
});
