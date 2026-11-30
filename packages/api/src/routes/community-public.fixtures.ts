import { mock } from "bun:test";
import { Hono } from "hono";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import type { AppEnv } from "../types.ts";

// Shared stand-ins of the community-public.*.test.ts files: community reads,
// replies, likes, profiles and events. The database is a stub that records
// each query; the clock is fixed by each test file.
export const NOW = new Date("2026-06-01T12:00:00.000Z");
export const POST_ID = "66db00000000000000000001";
export const EVENT_ID = "66db00000000000000000002";
export const PROJECT_ID = "66db00000000000000000003";

export const budgets = fakeBudgetDatabase();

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

export function id(value: string) {
	return { toString: () => value };
}

export let findLog: QueryLog = {};
export let results: Record<string, unknown> = {};
export let calls: Record<string, unknown[][]> = {};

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

// The signed-in user of the next request; null for a visitor.
export const session = { viewer: null as AppEnv["Variables"]["user"] };
const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	c.set("user", session.viewer);
	await next();
});
app.route("/community", community);

export const signedIn = {
	id: "user-1",
	email: "ada@example.test",
	name: "Ada",
} as AppEnv["Variables"]["user"];

export const publicProfile = {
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

export function comment(n: number) {
	return {
		_id: id(`comment-${n}`),
		authorHandle: `h${n}`,
		authorId: `author-${n}`,
		authorName: `N${n}`,
		body: `reply ${n}`,
		createdAt: NOW,
	};
}

export const storedPost = {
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

export const storedProject = {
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

export const storedEvent = {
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

export function resetCommunityFixtures() {
	session.viewer = null;
	findLog = {};
	results = {};
	calls = {};
	budgets.reset();
}

export function send(method: string, path: string, body?: unknown) {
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
