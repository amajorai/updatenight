import { mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// Shared stand-ins of the community-public.*.test.ts files: community reads,
// replies, likes, profiles and events. The database is a stub that records
// each query; the clock is fixed by each test file.
export const NOW = new Date("2026-06-01T12:00:00.000Z");
export const POST_ID = "66db00000000000000000001";
export const EVENT_ID = "66db00000000000000000002";
export const PROJECT_ID = "66db00000000000000000003";

export const budgets = fakeBudgetDatabase();

export function id(value: string) {
	return { toString: () => value };
}

export let findLog: QueryLog = {};
export let results: Record<string, unknown> = {};
export let calls: Record<string, unknown[][]> = {};

class Sequence {
	readonly answers: unknown[];
	constructor(answers: unknown[]) {
		this.answers = answers;
	}
}

/** Answers for a stub that is called more than once in one request. */
export function sequence(...answers: unknown[]) {
	return new Sequence(answers);
}

function model(name: string, methods: string[]) {
	return Object.fromEntries(
		methods.map((method) => {
			const key = `${name}.${method}`;
			return [
				method,
				mock((...args: unknown[]) => {
					calls[key] = [...(calls[key] ?? []), args];
					// A list in sequence() answers one call after another.
					const stored = results[key];
					const result =
						stored instanceof Sequence
							? stored.answers[calls[key].length - 1]
							: stored;
					if (result instanceof Error) {
						return fakeQuery(
							Promise.reject(result) as Promise<unknown>,
							findLog
						);
					}
					if (
						method === "create" ||
						method === "updateMany" ||
						method === "updateOne"
					) {
						return Promise.resolve(result);
					}
					if (method === "exists" || method === "countDocuments") {
						return Promise.resolve(result);
					}
					if (method === "aggregate") {
						return Promise.resolve(result ?? []);
					}
					return fakeQuery(result ?? null, findLog);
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
	"updateOne",
];

mock.module("@updatenight/db", () => ({
	BuildEvent: model("BuildEvent", [...READS, ...WRITES]),
	BuilderProfile: model("BuilderProfile", [...READS, ...WRITES]),
	CommunityPost: model("CommunityPost", [...READS, ...WRITES]),
	DomainVerification: {
		...model("DomainVerification", [...READS, ...WRITES, "deleteOne"]),
		// No proofs unless a test stores some.
		find: (...args: unknown[]) => {
			const key = "DomainVerification.find";
			calls[key] = [...(calls[key] ?? []), args];
			const stored = results[key] ?? [];
			return fakeQuery(
				stored instanceof Error
					? (Promise.reject(stored) as Promise<unknown>)
					: stored,
				{}
			);
		},
	},
	// The memberships of teams, read for the badge of a team's domain.
	client: {
		db: () => ({
			collection: () => ({
				find: (...args: unknown[]) => {
					calls["member.find"] = [...(calls["member.find"] ?? []), args];
					return {
						toArray: () => Promise.resolve(results["member.find"] ?? []),
					};
				},
			}),
		}),
	},
	connectMongo: budgets.connectMongo,
	Entry: model("Entry", READS),
	ItemReaction: model("ItemReaction", [...READS, ...WRITES]),
	News: model("News", READS),
	ShowcaseProject: model("ShowcaseProject", [...READS, ...WRITES]),
	User: model("User", ["findById"]),
	View: budgets.View,
}));

const { community } = await import("./community.ts");

// The signed-in user of the next request; null for a visitor.
export const session = { viewer: null as AppEnv["Variables"]["user"] };
const app = appWithViewer("/community", community, () => session.viewer);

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

export const storedPost = {
	_id: id(POST_ID),
	authorHandle: "ada-builds",
	authorId: "user-1",
	authorName: "Ada",
	body: "Shipped",
	createdAt: NOW,
	likedBy: ["user-1", "user-2"],
	ownerPublic: true,
	projectId: undefined,
	replyCount: 7,
	replyToId: null,
	rootId: null,
	status: "published",
	tags: ["ai"],
	target: null,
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
