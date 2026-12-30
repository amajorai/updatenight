import { describe, expect, it, mock } from "bun:test";
import type {
	FollowListResult,
	FollowStats,
	PostStats,
} from "@updatenight/types";
import { Hono } from "hono";
import type { FollowTarget } from "../lib/follows.ts";
import type { StatsPost } from "../lib/post-stats.ts";
import type { AppEnv } from "../types.ts";
import {
	createFollowRoutes,
	type FollowRouteDeps,
	listPage,
	statsRange,
} from "./follows.ts";

const ADA: FollowTarget = {
	brandId: null,
	key: "ada",
	kind: "person",
	name: "Ada",
	orgId: null,
	ownerUserId: "ada-user",
	targetId: "ada-user",
};

const ACME: FollowTarget = {
	brandId: "brand1",
	key: "acme",
	kind: "publisher",
	name: "Acme",
	orgId: "org1",
	ownerUserId: null,
	targetId: "brand1",
};

const STATS: FollowStats = {
	daily: [
		{
			date: "2026-12-13",
			followers: 1,
			gained: 1,
			lost: 0,
			uniqueViewers: 2,
			views: 4,
		},
	],
	days: 30,
	key: "acme",
	kind: "publisher",
	name: "Acme",
	timeZone: "Asia/Singapore",
	top: [],
	totals: { followers: 1, gained: 1, lost: 0, uniqueViewers: 2, views: 4 },
};

const POST: StatsPost = {
	_id: "post1",
	authorHandle: "ada",
	authorId: "ada-user",
	authorName: "Ada",
	body: "Shipped the parser",
	viewCount: 9,
};

const POST_STATS: PostStats = {
	daily: [{ date: "2026-12-13", uniqueViewers: 2, views: 3 }],
	days: 30,
	handle: "ada",
	id: "post1",
	path: "/posts/post1",
	timeZone: "Asia/Singapore",
	title: "Shipped the parser",
	totals: { allTimeViews: 9, uniqueViewers: 2, views: 3 },
};

const LIST: FollowListResult = {
	hidden: 1,
	items: [
		{
			key: "grace",
			kind: "person",
			name: "Grace",
			since: "2026-12-13T01:00:00.000Z",
			summary: "Builds compilers",
		},
	],
	key: "ada",
	limit: 30,
	name: "Ada",
	page: 1,
	total: 1,
};

function setup(
	overrides: Partial<FollowRouteDeps> = {},
	user: { id: string } | null = null
) {
	const deps: FollowRouteDeps = {
		countFollowers: mock(async () => 3),
		countFollowing: mock(async () => 2),
		findTarget: mock((kind: string, key: string) => {
			if (kind === "person" && key === "ada") {
				return Promise.resolve(ADA);
			}
			return Promise.resolve(
				kind === "publisher" && key === "acme" ? ACME : null
			);
		}),
		findPost: mock((id: string) =>
			Promise.resolve(id === "post1" ? POST : null)
		),
		follow: mock(async () => true),
		isFollowing: mock(async () => false),
		isOrgMember: mock(
			async (userId: string, orgId: string) =>
				userId === "member" && orgId === "org1"
		),
		listFollowers: mock(async () => LIST),
		listFollowing: mock(async () => ({ ...LIST, hidden: 0 })),
		loadPostStats: mock(async () => POST_STATS),
		loadStats: mock(async () => STATS),
		overBudget: mock(async () => false),
		selfPerson: mock(async (userId: string) =>
			userId === "ada-user" ? ADA : null
		),
		unfollow: mock(async () => true),
		...overrides,
	};
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set("user", user as AppEnv["Variables"]["user"]);
		c.set("session", null);
		await next();
	});
	app.route("/", createFollowRoutes(deps));
	return { app, deps };
}

describe("GET /follows/:kind/:key", () => {
	it("answers the counts to anyone", async () => {
		const { app } = setup();
		const res = await app.request("/follows/person/ada");
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			followed: false,
			followers: 3,
			following: 2,
			own: false,
		});
	});

	it("has no following count for a publisher", async () => {
		const { app, deps } = setup();
		const res = await app.request("/follows/publisher/acme");
		expect((await res.json()).following).toBeNull();
		expect(deps.countFollowing).not.toHaveBeenCalled();
	});

	it("tells a follower they follow it", async () => {
		const { app } = setup(
			{ isFollowing: mock(async () => true) },
			{ id: "reader" }
		);
		const res = await app.request("/follows/person/ada");
		expect((await res.json()).followed).toBe(true);
	});

	it("marks the owner and the team member as owning the page", async () => {
		const own = await setup({}, { id: "ada-user" }).app.request(
			"/follows/person/ada"
		);
		expect((await own.json()).own).toBe(true);
		const member = await setup({}, { id: "member" }).app.request(
			"/follows/publisher/acme"
		);
		expect((await member.json()).own).toBe(true);
		const reader = await setup({}, { id: "reader" }).app.request(
			"/follows/publisher/acme"
		);
		expect((await reader.json()).own).toBe(false);
	});

	it("answers 404 for an unknown kind, bad key or unknown target", async () => {
		const { app, deps } = setup();
		expect((await app.request("/follows/robot/ada")).status).toBe(404);
		expect((await app.request("/follows/person/%20bad")).status).toBe(404);
		expect((await app.request("/follows/person/nobody")).status).toBe(404);
		expect(deps.findTarget).toHaveBeenCalledTimes(1);
	});
});

describe("PUT and DELETE /follows/:kind/:key", () => {
	it("asks to sign in first", async () => {
		const { app, deps } = setup();
		const res = await app.request("/follows/person/ada", { method: "PUT" });
		expect(res.status).toBe(401);
		expect(deps.follow).not.toHaveBeenCalled();
	});

	it("follows and stops following", async () => {
		const { app, deps } = setup({}, { id: "reader" });
		const put = await app.request("/follows/publisher/acme", {
			method: "PUT",
		});
		expect(put.status).toBe(200);
		expect(deps.follow).toHaveBeenCalledWith(ACME, "reader");
		const del = await app.request("/follows/publisher/acme", {
			method: "DELETE",
		});
		expect(del.status).toBe(200);
		expect(deps.unfollow).toHaveBeenCalledWith(ACME, "reader");
	});

	it("credits the post a new follow of a person came from, and no other", async () => {
		const followFromPost = mock(async () => true);
		const put = async (
			path: string,
			overrides: Partial<FollowRouteDeps> = {}
		) => {
			const { app } = setup({ followFromPost, ...overrides }, { id: "reader" });
			return (await app.request(path, { method: "PUT" })).status;
		};
		expect(await put("/follows/person/ada?via=post1")).toBe(200);
		expect(followFromPost).toHaveBeenCalledTimes(1);
		expect(followFromPost).toHaveBeenCalledWith({
			authorId: "ada-user",
			followerId: "reader",
			postId: "post1",
		});
		// No post named, a publisher, or a follow that was there already.
		await put("/follows/person/ada");
		await put("/follows/publisher/acme?via=post1");
		await put("/follows/person/ada?via=post1", {
			follow: mock(async () => false),
		});
		expect(followFromPost).toHaveBeenCalledTimes(1);
		// A count that fails does not fail the follow.
		const failing = mock(() => Promise.reject(new Error("down")));
		expect(
			await put("/follows/person/ada?via=post1", { followFromPost: failing })
		).toBe(200);
		expect(failing).toHaveBeenCalledTimes(1);
	});
	it("never follows your own profile or publisher", async () => {
		const self = setup({}, { id: "ada-user" });
		const res = await self.app.request("/follows/person/ada", {
			method: "PUT",
		});
		expect(res.status).toBe(400);
		expect(self.deps.follow).not.toHaveBeenCalled();
		const member = setup({}, { id: "member" });
		const org = await member.app.request("/follows/publisher/acme", {
			method: "PUT",
		});
		expect(org.status).toBe(400);
		expect(member.deps.follow).not.toHaveBeenCalled();
	});

	it("answers 404 for an unknown target", async () => {
		const { app, deps } = setup({}, { id: "reader" });
		const res = await app.request("/follows/person/nobody", {
			method: "PUT",
		});
		expect(res.status).toBe(404);
		expect(deps.follow).not.toHaveBeenCalled();
	});

	it("answers 429 over the write budget", async () => {
		const { app, deps } = setup(
			{ overBudget: mock(async () => true) },
			{ id: "reader" }
		);
		const res = await app.request("/follows/person/ada", { method: "PUT" });
		expect(res.status).toBe(429);
		expect(deps.follow).not.toHaveBeenCalled();
	});

	it("refuses a write from another site", async () => {
		const { app, deps } = setup({}, { id: "reader" });
		const res = await app.request("/follows/person/ada", {
			method: "PUT",
			headers: { cookie: "a=b", origin: "https://evil.example" },
		});
		expect(res.status).toBe(403);
		expect(deps.follow).not.toHaveBeenCalled();
	});
});

describe("follower and following lists", () => {
	it("lists the followers of a person or publisher, a page at a time", async () => {
		const { app, deps } = setup();
		const res = await app.request("/follows/publisher/acme/followers?page=2");
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual(LIST);
		expect(deps.listFollowers).toHaveBeenCalledWith(ACME, 2);
	});

	it("lists who a person follows", async () => {
		const { app, deps } = setup();
		const res = await app.request("/follows/person/ada/following?page=x");
		expect(res.status).toBe(200);
		expect(deps.listFollowing).toHaveBeenCalledWith(ADA, 1);
	});

	it("answers 404 for an unknown target", async () => {
		const { app } = setup();
		expect((await app.request("/follows/person/nobody/followers")).status).toBe(
			404
		);
		expect((await app.request("/follows/person/nobody/following")).status).toBe(
			404
		);
		expect(
			(await app.request("/follows/publisher/acme/following")).status
		).toBe(404);
	});
});

describe("GET /follow-stats", () => {
	it("shows a person their own stats in the asked range", async () => {
		const { app, deps } = setup({}, { id: "ada-user" });
		const res = await app.request("/follow-stats/person?days=90");
		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toBe("private, no-store");
		expect(deps.loadStats).toHaveBeenCalledWith(ADA, 90);
	});

	it("needs a sign-in and a profile", async () => {
		const none = setup({}, { id: "reader" });
		expect((await none.app.request("/follow-stats/person")).status).toBe(404);
		expect((await setup().app.request("/follow-stats/person")).status).toBe(
			401
		);
	});

	it("shows publisher stats to team members only", async () => {
		const member = setup({}, { id: "member" });
		const ok = await member.app.request("/follow-stats/publisher/acme");
		expect(ok.status).toBe(200);
		expect(await ok.json()).toEqual(STATS);
		expect(member.deps.loadStats).toHaveBeenCalledWith(ACME, 30);
		const reader = setup({}, { id: "reader" });
		const no = await reader.app.request("/follow-stats/publisher/acme");
		expect(no.status).toBe(403);
		expect(reader.deps.loadStats).not.toHaveBeenCalled();
		const visitor = await setup().app.request("/follow-stats/publisher/acme");
		expect(visitor.status).toBe(401);
	});
});

describe("GET /follow-stats/post/:id", () => {
	it("shows the author the views of their post in the asked range", async () => {
		const { app, deps } = setup({}, { id: "ada-user" });
		const res = await app.request("/follow-stats/post/post1?days=7");
		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toBe("private, no-store");
		expect(await res.json()).toEqual(POST_STATS);
		expect(deps.loadPostStats).toHaveBeenCalledWith(POST, 7);
	});

	it("shows them to no one else", async () => {
		const reader = setup({}, { id: "reader" });
		const no = await reader.app.request("/follow-stats/post/post1");
		expect(no.status).toBe(403);
		expect(reader.deps.loadPostStats).not.toHaveBeenCalled();
		const visitor = setup();
		expect((await visitor.app.request("/follow-stats/post/post1")).status).toBe(
			401
		);
		expect(visitor.deps.findPost).not.toHaveBeenCalled();
	});

	it("answers 404 for a post that is not there", async () => {
		const { app, deps } = setup({}, { id: "ada-user" });
		expect((await app.request("/follow-stats/post/gone")).status).toBe(404);
		expect(deps.loadPostStats).not.toHaveBeenCalled();
	});
});

describe("query parsing", () => {
	it("takes 7, 30 or 90 days, else 30", () => {
		expect(statsRange("7")).toBe(7);
		expect(statsRange("90")).toBe(90);
		expect(statsRange("14")).toBe(30);
		expect(statsRange(undefined)).toBe(30);
	});

	it("takes a whole page number, else 1", () => {
		expect(listPage("3")).toBe(3);
		expect(listPage("0")).toBe(1);
		expect(listPage("1.5")).toBe(1);
		expect(listPage("abc")).toBe(1);
		expect(listPage(undefined)).toBe(1);
	});
});
