import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
} from "bun:test";
import { Hono } from "hono";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import type { AppEnv } from "../types.ts";

// Community reads, replies, likes, profiles and events. The database is a
// stub that records each query; the clock is fixed.
const NOW = new Date("2026-06-01T12:00:00.000Z");
const POST_ID = "66db00000000000000000001";
const EVENT_ID = "66db00000000000000000002";
const PROJECT_ID = "66db00000000000000000003";

const budgets = fakeBudgetDatabase();

interface QueryLog {
	limit?: number;
	select?: string;
	skip?: number;
	sort?: Record<string, number>;
}

// A mongoose-like query: chainable, awaitable directly or through lean().
function query<T>(result: T, log: QueryLog = {}) {
	const chain = {
		limit: (value: number) => {
			log.limit = value;
			return chain;
		},
		lean: () => Promise.resolve(result),
		select: (value: string) => {
			log.select = value;
			return chain;
		},
		skip: (value: number) => {
			log.skip = value;
			return chain;
		},
		sort: (value: Record<string, number>) => {
			log.sort = value;
			return chain;
		},
		// biome-ignore lint/suspicious/noThenProperty: a mongoose query is awaitable
		then: (
			resolve: (value: T) => unknown,
			reject?: (error: unknown) => unknown
		) => Promise.resolve(result).then(resolve, reject),
	};
	return chain;
}

function id(value: string) {
	return { toString: () => value };
}

let findLog: QueryLog = {};
let results: Record<string, unknown> = {};
let calls: Record<string, unknown[][]> = {};

function model(name: string, methods: string[]) {
	return Object.fromEntries(
		methods.map((method) => {
			const key = `${name}.${method}`;
			return [
				method,
				mock((...args: unknown[]) => {
					calls[key] = [...(calls[key] ?? []), args];
					const result = results[key];
					if (result instanceof Error) {
						return query(Promise.reject(result) as unknown, findLog);
					}
					if (method === "create" || method === "updateMany") {
						return Promise.resolve(result);
					}
					if (method === "exists" || method === "countDocuments") {
						return Promise.resolve(result);
					}
					if (method === "aggregate") {
						return Promise.resolve(result ?? []);
					}
					return query(result ?? null, findLog);
				}),
			];
		})
	);
}

const READS = ["find", "findOne", "countDocuments", "aggregate", "exists"];
const WRITES = [
	"create",
	"findOneAndUpdate",
	"findByIdAndUpdate",
	"updateMany",
];

mock.module("@updatenight/db", () => ({
	BuildEvent: model("BuildEvent", [...READS, ...WRITES]),
	BuilderProfile: model("BuilderProfile", [...READS, ...WRITES]),
	CommunityPost: model("CommunityPost", [...READS, ...WRITES]),
	connectMongo: budgets.connectMongo,
	ShowcaseProject: model("ShowcaseProject", [...READS, ...WRITES]),
	View: budgets.View,
}));

const { community } = await import("./community.ts");

let viewer: AppEnv["Variables"]["user"] = null;
const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	c.set("user", viewer);
	await next();
});
app.route("/community", community);

const signedIn = {
	id: "user-1",
	email: "ada@example.test",
	name: "Ada",
} as AppEnv["Variables"]["user"];

const publicProfile = {
	_id: id("profile-1"),
	accountType: "builder",
	bio: "Builds tools",
	displayName: "Ada",
	email: "ada@example.test",
	handle: "ada-builds",
	headline: "Maker",
	isPublic: true,
	location: "Singapore",
	openToWork: true,
	skills: ["rust"],
	userId: "user-1",
	websiteUrl: "https://ada.example",
};

function comment(n: number) {
	return {
		_id: id(`comment-${n}`),
		authorHandle: `h${n}`,
		authorId: `author-${n}`,
		authorName: `N${n}`,
		body: `reply ${n}`,
		createdAt: NOW,
	};
}

const storedPost = {
	_id: id(POST_ID),
	authorHandle: "ada-builds",
	authorId: "user-1",
	authorName: "Ada",
	body: "Shipped",
	comments: [1, 2, 3, 4, 5, 6, 7].map(comment),
	createdAt: NOW,
	likedBy: ["user-1", "user-2"],
	ownerPublic: true,
	projectId: undefined,
	status: "published",
	tags: ["ai"],
	type: "build-update",
};

const storedProject = {
	_id: id(PROJECT_ID),
	category: "tools",
	coverStyle: "violet",
	createdAt: NOW,
	demoUrl: "https://demo.example",
	description: "A tool",
	ownerHandle: "ada-builds",
	ownerId: "user-1",
	ownerName: "Ada",
	ownerPublic: true,
	sourceUrl: "https://github.com/ada/tool",
	status: "published",
	tags: ["cli"],
	tagline: "Fast",
	title: "Tool",
	type: "tool",
};

const storedEvent = {
	_id: id(EVENT_ID),
	description: "Build night",
	endsAt: new Date("2026-06-02T12:00:00.000Z"),
	location: "",
	mode: "online",
	organizerHandle: "ada-builds",
	organizerId: "user-1",
	organizerName: "Ada",
	ownerPublic: true,
	participantIds: ["user-1", "user-3"],
	prize: "",
	registrationUrl: undefined,
	startsAt: new Date("2026-06-02T10:00:00.000Z"),
	status: "published",
	tags: [],
	title: "Hack",
	type: "hackathon",
};

beforeAll(() => {
	setSystemTime(NOW);
});

afterAll(() => {
	setSystemTime();
});

beforeEach(() => {
	viewer = null;
	findLog = {};
	results = {};
	calls = {};
	budgets.reset();
});

function send(method: string, path: string, body?: unknown) {
	return app.request(`/community${path}`, {
		method,
		...(body === undefined
			? {}
			: {
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				}),
	});
}

describe("community feed", () => {
	it("lists only published posts of public owners, newest first, paged", async () => {
		results["CommunityPost.find"] = [storedPost];
		results["CommunityPost.countDocuments"] = 41;
		const response = await send("GET", "/feed?limit=20&page=3");
		const body = (await response.json()) as Record<string, unknown>;

		expect(response.status).toBe(200);
		expect(calls["CommunityPost.find"]?.[0]?.[0]).toEqual({
			status: "published",
			ownerPublic: true,
		});
		expect(findLog).toEqual({ limit: 20, skip: 40, sort: { createdAt: -1 } });
		expect(body).toMatchObject({ limit: 20, page: 3, total: 41 });
	});

	it("shows the last five replies and the counts, and no account ids", async () => {
		results["CommunityPost.find"] = [storedPost];
		results["CommunityPost.countDocuments"] = 1;
		const response = await send("GET", "/feed");
		const text = await response.text();
		const [post] = (JSON.parse(text) as { items: Record<string, unknown>[] })
			.items;

		expect(post).toMatchObject({
			id: POST_ID,
			author: { handle: "ada-builds", name: "Ada" },
			commentCount: 7,
			likeCount: 2,
			liked: false,
		});
		expect(
			(post?.comments as { body: string }[]).map((reply) => reply.body)
		).toEqual(["reply 3", "reply 4", "reply 5", "reply 6", "reply 7"]);
		for (const privateValue of ["user-1", "user-2", "author-1", "author-7"]) {
			expect(text).not.toContain(privateValue);
		}
	});

	it("tells a signed-in viewer which posts they liked", async () => {
		viewer = signedIn;
		results["CommunityPost.find"] = [storedPost];
		const response = await send("GET", "/feed");
		const { items } = (await response.json()) as {
			items: { liked: boolean }[];
		};

		expect(items[0]?.liked).toBe(true);
	});

	it("ranks trending posts by likes and replies with the same visibility filter", async () => {
		results["CommunityPost.aggregate"] = [];
		results["CommunityPost.countDocuments"] = 0;
		await send("GET", "/feed?sort=trending&page=2&limit=10");
		const [pipeline] = calls["CommunityPost.aggregate"]?.[0] as [
			Record<string, unknown>[],
		];

		expect(pipeline[0]).toEqual({
			$match: { status: "published", ownerPublic: true },
		});
		expect(pipeline).toContainEqual({
			$sort: { engagement: -1, createdAt: -1 },
		});
		expect(pipeline).toContainEqual({ $skip: 10 });
		expect(pipeline).toContainEqual({ $limit: 10 });
		expect(calls["CommunityPost.find"]).toBeUndefined();
	});
});

describe("likes", () => {
	it("needs a signed-in user and a valid post id", async () => {
		expect((await send("POST", `/feed/${POST_ID}/like`)).status).toBe(401);
		viewer = signedIn;
		expect((await send("POST", "/feed/not-an-id/like")).status).toBe(400);
		expect(calls["CommunityPost.findOne"]).toBeUndefined();
	});

	it("answers 404 for a post that is not public", async () => {
		viewer = signedIn;
		const response = await send("POST", `/feed/${POST_ID}/like`);

		expect(response.status).toBe(404);
		expect(calls["CommunityPost.findOne"]?.[0]?.[0]).toEqual({
			_id: POST_ID,
			status: "published",
			ownerPublic: true,
		});
		expect(calls["CommunityPost.findByIdAndUpdate"]).toBeUndefined();
	});

	it("likes a post the user has not liked and unlikes one they have", async () => {
		viewer = signedIn;
		results["CommunityPost.findOne"] = { likedBy: ["user-2"] };
		results["CommunityPost.findByIdAndUpdate"] = {
			likedBy: ["user-2", "user-1"],
		};
		const liked = await send("POST", `/feed/${POST_ID}/like`);

		expect(await liked.json()).toEqual({ liked: true, likeCount: 2 });
		expect(calls["CommunityPost.findByIdAndUpdate"]?.[0]?.[1]).toEqual({
			$addToSet: { likedBy: "user-1" },
		});

		results["CommunityPost.findOne"] = { likedBy: ["user-2", "user-1"] };
		results["CommunityPost.findByIdAndUpdate"] = { likedBy: ["user-2"] };
		const unliked = await send("POST", `/feed/${POST_ID}/like`);

		expect(await unliked.json()).toEqual({ liked: false, likeCount: 1 });
		expect(calls["CommunityPost.findByIdAndUpdate"]?.[1]?.[1]).toEqual({
			$pull: { likedBy: "user-1" },
		});
	});
});

describe("replies", () => {
	const reply = { body: "  Nice work  " };

	it("needs a public profile before replying, and spends no budget without one", async () => {
		viewer = signedIn;
		const response = await send("POST", `/feed/${POST_ID}/comments`, reply);

		expect(response.status).toBe(409);
		expect(budgets.counts.size).toBe(0);
		expect(calls["CommunityPost.findOneAndUpdate"]).toBeUndefined();
	});

	it("adds a trimmed reply under the profile name, with the cap in the write", async () => {
		viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		results["CommunityPost.findOneAndUpdate"] = {
			comments: [
				{
					...comment(1),
					authorHandle: "ada-builds",
					authorName: "Ada",
					body: "Nice work",
				},
			],
		};
		const response = await send("POST", `/feed/${POST_ID}/comments`, reply);
		const [filter, update] = calls["CommunityPost.findOneAndUpdate"]?.[0] as [
			Record<string, unknown>,
			{ $push: { comments: Record<string, unknown> } },
		];

		expect(response.status).toBe(201);
		expect(await response.json()).toMatchObject({
			commentCount: 1,
			comment: { author: { handle: "ada-builds", name: "Ada" } },
		});
		expect(filter).toMatchObject({
			_id: POST_ID,
			ownerPublic: true,
			status: "published",
		});
		const capKey = Object.keys(filter).find((key) =>
			key.startsWith("comments.")
		);
		expect(capKey).toBeDefined();
		expect(filter[capKey as string]).toEqual({ $exists: false });
		expect(update.$push.comments).toEqual({
			authorHandle: "ada-builds",
			authorId: "user-1",
			authorName: "Ada",
			body: "Nice work",
		});
	});

	it("answers 409 at the reply limit and 404 for a post that is gone", async () => {
		viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		results["CommunityPost.exists"] = { _id: POST_ID };
		const full = await send("POST", `/feed/${POST_ID}/comments`, reply);
		expect(full.status).toBe(409);

		results["CommunityPost.exists"] = null;
		const gone = await send("POST", `/feed/${POST_ID}/comments`, reply);
		expect(gone.status).toBe(404);
	});
});

describe("projects", () => {
	it("searches the text of the user literally, not as a pattern", async () => {
		results["ShowcaseProject.find"] = [];
		results["ShowcaseProject.countDocuments"] = 0;
		await send("GET", "/projects?q=a.b(c&category=tools&type=tool");
		const [filter] = calls["ShowcaseProject.find"]?.[0] as [
			{ $or: { title: RegExp }[] } & Record<string, unknown>,
		];

		expect(filter).toMatchObject({
			category: "tools",
			ownerPublic: true,
			status: "published",
			type: "tool",
		});
		const pattern = filter.$or[0]?.title as RegExp;
		expect(pattern.test("xa.b(cx")).toBe(true);
		expect(pattern.test("aXb(c")).toBe(false);
		expect(pattern.flags).toBe("i");
	});

	it("shows a public project without the owner account id", async () => {
		results["ShowcaseProject.findOne"] = storedProject;
		const response = await send("GET", `/projects/${PROJECT_ID}`);
		const text = await response.text();

		expect(response.status).toBe(200);
		expect(JSON.parse(text)).toMatchObject({
			id: PROJECT_ID,
			owner: { handle: "ada-builds", name: "Ada" },
		});
		expect(text).not.toContain("user-1");
		expect(calls["ShowcaseProject.findOne"]?.[0]?.[0]).toEqual({
			_id: PROJECT_ID,
			status: "published",
			ownerPublic: true,
		});
	});

	it("answers 404 for a malformed id without asking the database, and for a hidden project", async () => {
		expect((await send("GET", "/projects/nope")).status).toBe(404);
		expect(calls["ShowcaseProject.findOne"]).toBeUndefined();
		expect((await send("GET", `/projects/${PROJECT_ID}`)).status).toBe(404);
	});
});

describe("talent directory", () => {
	it("lists public builders with their public project counts and no account data", async () => {
		results["BuilderProfile.find"] = [
			publicProfile,
			{ ...publicProfile, _id: id("profile-2"), userId: "user-9" },
		];
		results["BuilderProfile.countDocuments"] = 2;
		results["ShowcaseProject.aggregate"] = [{ _id: "user-1", count: 3 }];
		const response = await send(
			"GET",
			"/talent?skill=RUST&openToWork=true&q=a+b"
		);
		const text = await response.text();
		const { items } = JSON.parse(text) as {
			items: { projectCount: number }[];
		};

		expect(items.map((item) => item.projectCount)).toEqual([3, 0]);
		expect(calls["BuilderProfile.find"]?.[0]?.[0]).toMatchObject({
			accountType: "builder",
			isPublic: true,
			openToWork: true,
			skills: "rust",
		});
		const [pipeline] = calls["ShowcaseProject.aggregate"]?.[0] as [
			{ $match?: Record<string, unknown> }[],
		];
		expect(pipeline[0]?.$match).toEqual({
			ownerId: { $in: ["user-1", "user-9"] },
			ownerPublic: true,
			status: "published",
		});
		for (const privateValue of ["user-1", "user-9", "ada@example.test"]) {
			expect(text).not.toContain(privateValue);
		}
	});
});

describe("public people pages", () => {
	it("finds a handle in any case and shows only public work", async () => {
		results["BuilderProfile.findOne"] = publicProfile;
		results["ShowcaseProject.find"] = [storedProject];
		results["CommunityPost.find"] = [storedPost];
		const response = await send("GET", "/people/Ada-Builds");
		const text = await response.text();

		expect(response.status).toBe(200);
		expect(calls["BuilderProfile.findOne"]?.[0]?.[0]).toEqual({
			handle: "ada-builds",
			isPublic: true,
		});
		expect(calls["ShowcaseProject.find"]?.[0]?.[0]).toEqual({
			ownerId: "user-1",
			ownerPublic: true,
			status: "published",
		});
		expect(calls["CommunityPost.find"]?.[0]?.[0]).toEqual({
			authorId: "user-1",
			ownerPublic: true,
			status: "published",
		});
		expect(text).not.toContain("ada@example.test");
		expect(text).not.toContain('"userId"');
	});

	it("answers 404 for a private or missing profile", async () => {
		const response = await send("GET", "/people/hidden");

		expect(response.status).toBe(404);
		expect(calls["ShowcaseProject.find"]).toBeUndefined();
	});
});

describe("own builder profile", () => {
	const input = {
		accountType: "builder",
		displayName: " Ada L ",
		handle: "Ada-Builds",
		isPublic: true,
		skills: ["Rust", "rust"],
	};

	it("needs a signed-in user", async () => {
		expect((await send("GET", "/profile/self")).status).toBe(401);
		expect((await send("PUT", "/profile/self", input)).status).toBe(401);
	});

	it("refuses a handle another user holds before any write", async () => {
		viewer = signedIn;
		results["BuilderProfile.findOne"] = { _id: id("profile-2") };
		const response = await send("PUT", "/profile/self", input);

		expect(response.status).toBe(409);
		expect(calls["BuilderProfile.findOne"]?.[0]?.[0]).toEqual({
			handle: "ada-builds",
			userId: { $ne: "user-1" },
		});
		expect(calls["BuilderProfile.findOneAndUpdate"]).toBeUndefined();
		expect(calls["CommunityPost.updateMany"]).toBeUndefined();
	});

	it("answers 409 when the handle is taken in a race (duplicate key)", async () => {
		viewer = signedIn;
		results["BuilderProfile.findOneAndUpdate"] = Object.assign(
			new Error("E11000 duplicate key"),
			{ code: 11_000 }
		);
		const response = await send("PUT", "/profile/self", input);

		expect(response.status).toBe(409);
	});

	it("saves the normalized profile and carries name and handle to the user's work", async () => {
		viewer = signedIn;
		results["BuilderProfile.findOneAndUpdate"] = {
			...publicProfile,
			displayName: "Ada L",
		};
		const response = await send("PUT", "/profile/self", input);

		expect(response.status).toBe(200);
		const [filter, update] = calls["BuilderProfile.findOneAndUpdate"]?.[0] as [
			Record<string, unknown>,
			{ $set: Record<string, unknown>; $setOnInsert: Record<string, unknown> },
		];
		expect(filter).toEqual({ userId: "user-1" });
		expect(update.$set).toMatchObject({
			displayName: "Ada L",
			handle: "ada-builds",
			skills: ["rust"],
		});
		expect(update.$setOnInsert).toEqual({ userId: "user-1" });
		expect(calls["CommunityPost.updateMany"]).toEqual([
			[
				{ authorId: "user-1" },
				{
					$set: {
						authorHandle: "ada-builds",
						authorName: "Ada L",
						ownerPublic: true,
					},
				},
			],
		]);
		expect(calls["ShowcaseProject.updateMany"]).toHaveLength(1);
		expect(calls["BuildEvent.updateMany"]).toHaveLength(1);
	});

	it("hides all of the user's work before it saves a private profile", async () => {
		viewer = signedIn;
		results["BuilderProfile.findOneAndUpdate"] = {
			...publicProfile,
			isPublic: false,
		};
		await send("PUT", "/profile/self", { ...input, isPublic: false });

		for (const [key, owner] of [
			["CommunityPost.updateMany", "authorId"],
			["ShowcaseProject.updateMany", "ownerId"],
			["BuildEvent.updateMany", "organizerId"],
		] as const) {
			expect(calls[key]?.[0]).toEqual([
				{ [owner]: "user-1" },
				{ $set: { ownerPublic: false } },
			]);
			expect(
				(calls[key]?.[1]?.[1] as { $set: { ownerPublic: boolean } }).$set
					.ownerPublic
			).toBe(false);
		}
	});

	it("returns the user's own profile and every project of theirs", async () => {
		viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		results["ShowcaseProject.find"] = [storedProject];
		const response = await send("GET", "/profile/self");
		const body = (await response.json()) as {
			profile: { handle: string };
			projects: unknown[];
		};

		expect(body.profile.handle).toBe("ada-builds");
		expect(body.projects).toHaveLength(1);
		expect(calls["ShowcaseProject.find"]?.[0]?.[0]).toEqual({
			ownerId: "user-1",
		});
	});
});

describe("events", () => {
	it("lists upcoming events by start, past events newest first", async () => {
		results["BuildEvent.find"] = [storedEvent];
		results["BuildEvent.countDocuments"] = 1;
		viewer = signedIn;
		const upcoming = await send("GET", "/events");
		const { items } = (await upcoming.json()) as {
			items: { joined: boolean; participantCount: number }[];
		};

		expect(calls["BuildEvent.find"]?.[0]?.[0]).toEqual({
			status: "published",
			ownerPublic: true,
			endsAt: { $gte: NOW },
		});
		expect(findLog.sort).toEqual({ startsAt: 1 });
		expect(items[0]).toMatchObject({ joined: true, participantCount: 2 });

		await send("GET", "/events?window=past&type=meetup");
		expect(calls["BuildEvent.find"]?.[1]?.[0]).toEqual({
			status: "published",
			ownerPublic: true,
			endsAt: { $lt: NOW },
			type: "meetup",
		});
		expect(findLog.sort).toEqual({ startsAt: -1 });

		await send("GET", "/events?window=all");
		expect(calls["BuildEvent.find"]?.[2]?.[0]).toEqual({
			status: "published",
			ownerPublic: true,
		});
	});

	it("shows one public event and hides the participant ids", async () => {
		results["BuildEvent.findOne"] = storedEvent;
		const response = await send("GET", `/events/${EVENT_ID}`);
		const text = await response.text();

		expect(JSON.parse(text)).toMatchObject({ id: EVENT_ID, joined: false });
		expect(text).not.toContain("user-3");
		expect((await send("GET", "/events/bad")).status).toBe(404);
	});

	const newEvent = {
		description: "Ship something",
		endsAt: "2026-06-03T12:00:00.000Z",
		mode: "online",
		startsAt: "2026-06-03T10:00:00.000Z",
		title: "Build night",
		type: "meetup",
	};

	it("refuses an event that starts in the past", async () => {
		viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		const response = await send("POST", "/events", {
			...newEvent,
			startsAt: "2026-06-01T11:59:00.000Z",
		});

		expect(response.status).toBe(400);
		expect(calls["BuildEvent.create"]).toBeUndefined();
	});

	it("needs a public profile to host", async () => {
		viewer = signedIn;
		const response = await send("POST", "/events", newEvent);

		expect(response.status).toBe(409);
		expect(calls["BuildEvent.create"]).toBeUndefined();
	});

	it("creates the event under the profile of the host", async () => {
		viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		results["BuildEvent.create"] = { _id: id(EVENT_ID) };
		const response = await send("POST", "/events", newEvent);

		expect(response.status).toBe(201);
		expect(calls["BuildEvent.create"]?.[0]?.[0]).toMatchObject({
			organizerHandle: "ada-builds",
			organizerId: "user-1",
			ownerPublic: true,
			startsAt: new Date(newEvent.startsAt),
		});
	});

	it("answers 409 when registration is closed and lets a participant leave", async () => {
		viewer = signedIn;
		const closed = await send("POST", `/events/${EVENT_ID}/join`);
		expect(closed.status).toBe(409);

		const notJoined = await send("POST", `/events/${EVENT_ID}/leave`);
		expect(notJoined.status).toBe(404);
		expect(calls["BuildEvent.findOneAndUpdate"]?.[1]?.[0]).toEqual({
			_id: EVENT_ID,
			status: "published",
			ownerPublic: true,
			participantIds: "user-1",
		});

		results["BuildEvent.findOneAndUpdate"] = { participantIds: ["user-3"] };
		const left = await send("POST", `/events/${EVENT_ID}/leave`);
		expect(await left.json()).toEqual({ participantCount: 1, joined: false });
		expect(calls["BuildEvent.findOneAndUpdate"]?.[2]?.[1]).toEqual({
			$pull: { participantIds: "user-1" },
		});
	});
});
