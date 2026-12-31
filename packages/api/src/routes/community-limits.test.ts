import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer } from "../../test-fixtures/test-app.ts";

const budgets = fakeBudgetDatabase();
const POST_ID = "66db00000000000000000000";

let currentUserId = "user-1";
let hasProfile = true;
let postExists = true;

const createPost = mock((post: Record<string, unknown>) => {
	const saved = {
		_id: { toString: () => "66db000000000000000000aa" },
		createdAt: new Date(),
		likedBy: [],
		replyCount: 0,
		...post,
	};
	return Promise.resolve({ ...saved, toObject: () => saved });
});
const createProject = mock(async (_project: Record<string, unknown>) => ({
	_id: { toString: () => "project-1" },
}));
const createEvent = mock(async (_event: Record<string, unknown>) => ({
	_id: { toString: () => "event-1" },
}));
// The post a reply or a like names, as the routes read it.
const findPost = mock((_filter: Record<string, unknown>) => ({
	select: () => ({
		lean: async () =>
			postExists
				? { _id: POST_ID, likedBy: [], rootId: null, target: null }
				: null,
	}),
}));
const likePost = mock(
	(_filter: Record<string, unknown>, _update: Record<string, unknown>) => ({
		select: () => ({ lean: async () => ({ likedBy: [currentUserId] }) }),
	})
);
const countReply = mock(
	async (
		_filter: Record<string, unknown>,
		_update: Record<string, unknown>
	) => ({
		modifiedCount: 1,
	})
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
		exists: async () => (postExists ? { _id: POST_ID } : null),
		find: () => ({ select: () => ({ lean: async () => [] }) }),
		findOne: findPost,
		findOneAndUpdate: likePost,
		updateOne: countReply,
	},
	connectMongo: budgets.connectMongo,
	ShowcaseProject: { create: createProject },
	View: budgets.View,
}));

const { community } = await import("./community.ts");

const app = appWithViewer("/community", community, () => ({
	id: currentUserId,
	email: "builder@example.com",
	name: "Ada",
}));

function post(path: string, body: unknown): Response | Promise<Response> {
	return app.request(`/community${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

// Not in writes: a like needs no public profile and answers 200, not 201.
const likeWrite = () => post(`/feed/${POST_ID}/like`, {});

const writes = {
	post: () => post("/feed", { body: "Shipped it.", type: "build-update" }),
	comment: () => post("/feed", { body: "Nice work.", replyToId: POST_ID }),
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

const replyCreates = () =>
	createPost.mock.calls.filter(([row]) => row.type === "reply").length;

beforeEach(() => {
	budgets.reset();
	currentUserId = "user-1";
	hasProfile = true;
	postExists = true;
	createPost.mockClear();
	createProject.mockClear();
	createEvent.mockClear();
	findPost.mockClear();
	likePost.mockClear();
	countReply.mockClear();
	likePost.mockClear();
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

	it("admits 120 likes per user per hour and answers 429 for the next", async () => {
		expect(await statuses(likeWrite, 120)).toEqual(new Array(120).fill(200));

		const refused = await likeWrite();

		expect(refused.status).toBe(429);
		expect(likePost).toHaveBeenCalledTimes(120);
		expect(budgets.globalCount("community-like")).toBe(120);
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

	it("admits thirty replies per user per hour, apart from posts, and answers 429 for the next", async () => {
		expect(await statuses(writes.comment, 31)).toEqual([
			...new Array(30).fill(201),
			429,
		]);
		expect(replyCreates()).toBe(30);
		// Each reply counts on the post it answers (and up the thread from there).
		const counted = likePost.mock.calls.filter(
			([, update]) =>
				(update.$inc as Record<string, unknown> | undefined)?.replyCount === 1
		);
		expect(counted).toHaveLength(30);
		expect(counted[0]?.slice(0, 2)).toEqual([
			{ _id: POST_ID },
			{ $inc: { replyCount: 1 } },
		]);
		// Replies leave the post budget alone.
		expect((await writes.post()).status).toBe(201);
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
		expect(createPost).toHaveBeenCalledTimes(2);
		expect(replyCreates()).toBe(1);
		expect(createProject).toHaveBeenCalledTimes(1);
		expect(createEvent).toHaveBeenCalledTimes(1);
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

describe("community text caps", () => {
	it("answers 404 for a reply to a post that is gone, and spends nothing", async () => {
		postExists = false;
		const gone = await writes.comment();

		expect(gone.status).toBe(404);
		expect(findPost.mock.calls[0]?.[0]).toEqual({
			_id: POST_ID,
			status: "published",
			deletedAt: null,
		});
		expect(createPost).not.toHaveBeenCalled();
		expect(budgets.counts.size).toBe(0);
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
			post("/feed", { body: "x".repeat(2001), replyToId: POST_ID }),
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
