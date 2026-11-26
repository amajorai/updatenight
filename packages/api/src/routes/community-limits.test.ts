import { beforeEach, describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import type { AppEnv } from "../types.ts";

const budgets = fakeBudgetDatabase();
const POST_ID = "66db00000000000000000000";

let currentUserId = "user-1";
let hasProfile = true;
let storedComments: { _id: string; body: string }[] | null = [];
let postExists = true;

const createPost = mock(async (_post: Record<string, unknown>) => ({
	_id: { toString: () => "post-1" },
}));
const createProject = mock(async (_project: Record<string, unknown>) => ({
	_id: { toString: () => "project-1" },
}));
const createEvent = mock(async (_event: Record<string, unknown>) => ({
	_id: { toString: () => "event-1" },
}));
const pushComment = mock(
	(_filter: Record<string, unknown>, _update: Record<string, unknown>) => ({
		select: () => ({
			lean: async () => (storedComments ? { comments: storedComments } : null),
		}),
	})
);
const postLookup = mock(async (_filter: Record<string, unknown>) =>
	postExists ? { _id: POST_ID } : null
);

mock.module("@updatenight/db", () => ({
	BuildEvent: { create: createEvent },
	BuilderProfile: {
		findOne: () => ({
			lean: async () =>
				hasProfile
					? { handle: "ada-builds", displayName: "Ada", isPublic: true }
					: null,
		}),
	},
	CommunityPost: {
		create: createPost,
		exists: postLookup,
		findOneAndUpdate: pushComment,
	},
	connectMongo: budgets.connectMongo,
	ShowcaseProject: { create: createProject },
	View: budgets.View,
}));

const { community } = await import("./community.ts");

const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	c.set("user", {
		id: currentUserId,
		email: "builder@example.com",
		name: "Ada",
	});
	await next();
});
app.route("/community", community);

function post(path: string, body: unknown): Response | Promise<Response> {
	return app.request(`/community${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

const writes = {
	post: () => post("/feed", { body: "Shipped it.", type: "build-update" }),
	comment: () => post(`/feed/${POST_ID}/comments`, { body: "Nice work." }),
	project: () =>
		post("/projects", {
			category: "Developer tools",
			description: "A small example project.",
			tagline: "A tool for building faster.",
			title: "Build Kit",
			type: "tool",
		}),
	event: () =>
		post("/events", {
			description: "Build something in a weekend.",
			endsAt: new Date(Date.now() + 172_800_000).toISOString(),
			mode: "online",
			startsAt: new Date(Date.now() + 86_400_000).toISOString(),
			title: "Weekend build",
			type: "hackathon",
		}),
};

async function statuses(
	write: () => Response | Promise<Response>,
	times: number
) {
	const seen: number[] = [];
	for (let index = 0; index < times; index++) {
		seen.push((await write()).status);
	}
	return seen;
}

beforeEach(() => {
	budgets.reset();
	currentUserId = "user-1";
	hasProfile = true;
	storedComments = [{ _id: "comment-1", body: "Nice work." }];
	postExists = true;
	createPost.mockClear();
	createProject.mockClear();
	createEvent.mockClear();
	pushComment.mockClear();
	postLookup.mockClear();
});

describe("community write budgets", () => {
	it("admits ten posts per user per hour and answers 429 for the next", async () => {
		expect(await statuses(writes.post, 10)).toEqual(new Array(10).fill(201));

		const refused = await writes.post();

		expect(refused.status).toBe(429);
		expect(await refused.json()).toEqual({ error: "Too many requests" });
		expect(createPost).toHaveBeenCalledTimes(10);
		// A refused caller takes nothing from the shared daily budget.
		expect(budgets.globalCount("community-post")).toBe(10);

		currentUserId = "user-2";
		expect((await writes.post()).status).toBe(201);
	});

	it("gives projects and events the same hourly budget, each on its own", async () => {
		expect(await statuses(writes.project, 11)).toEqual([
			...new Array(10).fill(201),
			429,
		]);
		expect(await statuses(writes.event, 11)).toEqual([
			...new Array(10).fill(201),
			429,
		]);
		expect(createProject).toHaveBeenCalledTimes(10);
		expect(createEvent).toHaveBeenCalledTimes(10);
		// A user who used up projects and events can still post.
		expect((await writes.post()).status).toBe(201);
	});

	it("admits thirty replies per user per hour and answers 429 for the next", async () => {
		expect(await statuses(writes.comment, 31)).toEqual([
			...new Array(30).fill(201),
			429,
		]);
		expect(pushComment).toHaveBeenCalledTimes(30);
	});

	it("stops every user once the global daily budget of a kind is used up", async () => {
		const globalPerDay = {
			"community-post": 500,
			"community-comment": 2000,
			"community-project": 500,
			"community-event": 500,
		};
		for (const [kind, limit] of Object.entries(globalPerDay)) {
			budgets.setGlobalCount(kind, limit - 1);
		}
		for (const write of Object.values(writes)) {
			currentUserId = "last-admitted";
			expect((await write()).status).toBe(201);
			currentUserId = "one-too-many";
			const refused = await write();
			expect(refused.status).toBe(429);
			expect(await refused.json()).toEqual({ error: "Too many requests" });
		}
		for (const [kind, limit] of Object.entries(globalPerDay)) {
			expect(budgets.globalCount(kind)).toBe(limit);
		}
		expect(createPost).toHaveBeenCalledTimes(1);
		expect(createProject).toHaveBeenCalledTimes(1);
		expect(createEvent).toHaveBeenCalledTimes(1);
		expect(pushComment).toHaveBeenCalledTimes(1);
	});

	it("spends no budget on requests that fail validation or have no public profile", async () => {
		expect(
			(await post("/feed", { body: "", type: "build-update" })).status
		).toBe(400);
		hasProfile = false;
		for (const write of Object.values(writes)) {
			expect((await write()).status).toBe(409);
		}
		expect(budgets.counts.size).toBe(0);
	});
});

describe("community text and reply caps", () => {
	it("caps the replies of one post inside the write itself", async () => {
		const reply = await writes.comment();

		expect(reply.status).toBe(201);
		expect(pushComment.mock.calls[0]?.[0]).toEqual({
			_id: POST_ID,
			status: "published",
			ownerPublic: true,
			"comments.499": { $exists: false },
		});

		// The conditional push matched nothing although the post is there.
		storedComments = null;
		const full = await writes.comment();

		expect(full.status).toBe(409);
		expect(await full.json()).toEqual({
			error: "This post has reached its reply limit.",
		});

		postExists = false;
		expect((await writes.comment()).status).toBe(404);
	});

	it("refuses text fields and URLs over their length caps", async () => {
		const longUrl = `https://example.com/${"a".repeat(2048)}`;
		const project = {
			category: "Developer tools",
			description: "A small example project.",
			tagline: "A tool for building faster.",
			title: "Build Kit",
			type: "tool",
		};
		const oversized = [
			post("/feed", { body: "x".repeat(2001), type: "build-update" }),
			post(`/feed/${POST_ID}/comments`, { body: "x".repeat(801) }),
			post("/projects", { ...project, description: "x".repeat(2401) }),
			post("/projects", { ...project, title: "x".repeat(101) }),
			post("/projects", { ...project, demoUrl: longUrl }),
			post("/projects", { ...project, sourceUrl: longUrl }),
			post("/events", {
				description: "x".repeat(4001),
				endsAt: new Date(Date.now() + 172_800_000).toISOString(),
				mode: "online",
				startsAt: new Date(Date.now() + 86_400_000).toISOString(),
				title: "Weekend build",
				type: "hackathon",
			}),
			post("/events", {
				description: "Build something in a weekend.",
				endsAt: new Date(Date.now() + 172_800_000).toISOString(),
				mode: "online",
				registrationUrl: longUrl,
				startsAt: new Date(Date.now() + 86_400_000).toISOString(),
				title: "Weekend build",
				type: "hackathon",
			}),
		];
		for (const response of await Promise.all(oversized)) {
			expect(response.status).toBe(400);
		}
		expect(budgets.counts.size).toBe(0);
		expect(createPost).not.toHaveBeenCalled();
		expect(createProject).not.toHaveBeenCalled();
		expect(createEvent).not.toHaveBeenCalled();
	});
});
