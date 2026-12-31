import { beforeEach, describe, expect, it, mock } from "bun:test";
import { type FakeQuery, fakeQuery } from "@updatenight/db/testing/fake-query";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import type { QuickSearchResult } from "@updatenight/types";
import { withLoggedErrors } from "../../test-fixtures/logged-errors.ts";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import {
	expectAllPass,
	expectLimitAnswer,
	holdClock,
} from "../../test-fixtures/rate-limits.ts";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// The composer's quick search: posts, replies, people and projects for what
// a person types, followed through in-memory stores.

type Model = ReturnType<typeof memoryModel>;

const state = { peopleFail: false, textFail: false };

// A stand-in for a text index: $text matches a row when one of its words is
// a whole word of one of `fields`, in any case. The score sort is not
// modeled, so rows come in store order.
function withTextIndex(model: Model, fields: string[]) {
	const find = model.find as (filter: unknown) => FakeQuery<Doc[]>;
	return {
		...model,
		find: (filter: Doc) => {
			if (!("$text" in filter)) {
				return find(filter);
			}
			const { $text, ...rest } = filter;
			const words = String(($text as Doc).$search).split(" ");
			const anyWord = {
				$or: words.flatMap((word) =>
					fields.map((field) => ({
						[field]: { $regex: `\\b${word}\\b`, $options: "i" },
					}))
				),
			};
			return fakeQuery((log) => {
				if (state.textFail) {
					return Promise.reject(new Error("text index is being built"));
				}
				const query = find({ $and: [rest, anyWord] });
				return log.limit === undefined
					? query.lean()
					: query.limit(log.limit).lean();
			});
		},
	};
}

const POST_DEFAULTS: Doc = {
	deletedAt: null,
	likedBy: [],
	ownerPublic: true,
	replyCount: 0,
	replyToId: null,
	rootId: null,
	status: "published",
	tags: [],
	target: null,
	type: "discussion",
};

const budgets = fakeBudgetDatabase();
const posts = memoryModel([], POST_DEFAULTS);
const profiles = memoryModel([]);
const entries = memoryModel([]);
const reports = memoryModel([]);

const profileFind = profiles.find as (filter: unknown) => FakeQuery<Doc[]>;

mock.module("@updatenight/db", () => ({
	BuildEvent: memoryModel([]),
	BuilderProfile: {
		...profiles,
		find: (filter: unknown) =>
			state.peopleFail
				? fakeQuery(() => Promise.reject(new Error("profiles are down")))
				: profileFind(filter),
	},
	CommunityPost: withTextIndex(posts, ["body"]),
	connectMongo: budgets.connectMongo,
	Entry: withTextIndex(entries, ["name", "tagline"]),
	ItemReaction: memoryModel([]),
	News: memoryModel([]),
	Report: reports,
	ShowcaseProject: memoryModel([]),
	View: budgets.View,
}));

const { community } = await import("./community.ts");
const { KEYWORD_SEARCH_PER_MINUTE } = await import("../lib/public-writes.ts");
const { SEARCH_LIMIT_MESSAGES } = await import("../lib/search-limit-answer.ts");

type Viewer = AppEnv["Variables"]["user"];
const session = { viewer: null as Viewer };
const app = appWithViewer("/community", community, () => session.viewer);

const ADA = { id: "user-1", email: "ada@example.test", name: "Ada" } as Viewer;

const id = (n: number) => `ab${String(n).padStart(22, "0")}`;
const LAUNCH = id(1);
const HIDDEN = id(5);
const DELETED = id(6);
const DISCUSSION = id(2);

function post(n: number, body: string, more: Doc = {}): Doc {
	return {
		...POST_DEFAULTS,
		_id: id(n),
		authorHandle: "ada",
		authorName: "Ada Lovelace",
		authorId: "user-1",
		body,
		createdAt: new Date(`2026-12-0${(n % 9) + 1}T10:00:00Z`),
		...more,
	};
}

function seed() {
	posts.rows.push(
		post(
			1,
			"Shipping a **pixel** editor today, see [the demo](https://x.test)",
			{
				type: "launch",
			}
		),
		post(2, "Which pixel font do you like for a small screen?"),
		post(3, "A pixel shader that runs on a phone"),
		post(4, "More pixel art from the weekend"),
		post(5, "Secret hidden pixel post", { status: "hidden" }),
		post(6, "Removed pixel post", { deletedAt: new Date("2026-12-10") }),
		post(7, "Private pixel post", { ownerPublic: false }),
		post(8, "", { tags: ["pixel"] }),
		post(10, "Nice pixel work, the colors are great", {
			replyToId: LAUNCH,
			rootId: LAUNCH,
			type: "reply",
		}),
		post(11, "This pixel idea answers a hidden post", {
			replyToId: HIDDEN,
			rootId: DISCUSSION,
			type: "reply",
		}),
		post(12, "A pixel reply under a removed thread", {
			replyToId: DELETED,
			rootId: DELETED,
			type: "reply",
		}),
		post(13, "A hidden pixel reply", { status: "hidden", type: "reply" })
	);
	profiles.rows.push(
		{
			_id: id(20),
			contactEmail: "pa@example.test",
			displayName: "Hidden Pixel",
			handle: "pixelaaa",
			isPublic: false,
			userId: "user-20",
		},
		...["pixelada", "pixelben", "pixelcat", "pixeldan"].map((handle, i) => ({
			_id: id(21 + i),
			contactEmail: `${handle}@example.test`,
			displayName: `Person ${i}`,
			handle,
			isPublic: true,
			userId: `user-${21 + i}`,
		}))
	);
	entries.rows.push(
		{
			_id: id(30),
			kind: "mystery",
			name: "Pixel Thing",
			slug: "pixel-thing",
			status: "published",
		},
		{
			_id: id(31),
			kind: "tool",
			name: "Pixel Draft",
			slug: "pixel-draft",
			status: "draft",
		},
		{
			_id: id(32),
			github: { stars: 42 },
			kind: "tool",
			logo: "https://img.test/pixel.png",
			name: "Pixel Editor",
			slug: "pixel-editor",
			status: "published",
		},
		{
			_id: id(33),
			kind: "skill",
			name: "Pixel Kit",
			slug: "pixel-kit",
			status: "published",
		},
		{
			_id: id(34),
			kind: "mcp",
			name: "Pixel Lab",
			slug: "pixel-lab",
			status: "published",
		},
		{
			_id: id(35),
			kind: "tool",
			name: "Pixel Five",
			slug: "pixel-five",
			status: "published",
		}
	);
}

holdClock();

beforeEach(() => {
	for (const model of [posts, profiles, entries, reports]) {
		model.rows.length = 0;
	}
	budgets.reset();
	state.peopleFail = false;
	state.textFail = false;
	session.viewer = ADA;
	seed();
});

function quickSearch(q: string, address = "203.0.113.7") {
	return app.request(`/community/quick-search?q=${encodeURIComponent(q)}`, {
		headers: { "x-forwarded-for": address },
	});
}

async function answer(q: string): Promise<QuickSearchResult> {
	const response = await quickSearch(q);
	expect(response.status).toBe(200);
	return (await response.json()) as QuickSearchResult;
}

describe("GET /community/quick-search", () => {
	it("answers 400 to a query shorter than 2 characters", async () => {
		expect((await quickSearch("a")).status).toBe(400);
		expect((await quickSearch("  b  ")).status).toBe(400);
		expect((await app.request("/community/quick-search")).status).toBe(400);
		expect((await quickSearch("x".repeat(201))).status).toBe(400);
	});

	it("answers at most 3 rows in each group", async () => {
		const result = await answer("pixel");

		expect(result.q).toBe("pixel");
		expect(result.posts).toHaveLength(3);
		expect(result.people).toHaveLength(3);
		expect(result.projects).toHaveLength(3);
		expect(result.replies.length).toBeLessThanOrEqual(3);
	});

	it("leaves out hidden, deleted, private and empty posts and replies", async () => {
		const result = await answer("pixel");
		const ids = [...result.posts, ...result.replies].map((row) => row.id);

		expect(ids).not.toContain(id(5));
		expect(ids).not.toContain(id(6));
		expect(ids).not.toContain(id(7));
		expect(ids).not.toContain(id(8));
		expect(ids).not.toContain(id(13));
		expect(result.posts.map((row) => row.id)).toEqual([id(1), id(2), id(3)]);
	});

	it("answers a post as an excerpt with its author", async () => {
		const [first] = (await answer("pixel")).posts;

		expect(first).toEqual({
			author: { handle: "ada", name: "Ada Lovelace" },
			createdAt: "2026-12-02T10:00:00.000Z",
			excerpt: "Shipping a pixel editor today, see the demo",
			id: LAUNCH,
		});
	});

	it("gives each reply the first line of the post it answers", async () => {
		const { replies } = await answer("pixel");

		expect(replies.map((row) => [row.id, row.onTitle])).toEqual([
			[id(10), "Shipping a pixel editor today, see the demo"],
			// The post it answers is hidden: the thread names it.
			[id(11), "Which pixel font do you like for a small screen?"],
		]);
		// The reply whose post and thread are both removed is left out.
	});

	it("answers people with a handle and a name, never an email or an id", async () => {
		const response = await quickSearch("pixel");
		const text = await response.text();
		const { people } = JSON.parse(text) as QuickSearchResult;

		expect(people).toEqual([
			{ handle: "pixelada", name: "Person 0" },
			{ handle: "pixelben", name: "Person 1" },
			{ handle: "pixelcat", name: "Person 2" },
		]);
		expect(text).not.toContain("example.test");
		expect(text).not.toContain("user-");
	});

	it("finds a person by a handle typed with an @ and by a part of the name", async () => {
		expect((await answer("@pixelcat")).people).toEqual([
			{ handle: "pixelcat", name: "Person 2" },
		]);
		expect((await answer("son 3")).people).toEqual([
			{ handle: "pixeldan", name: "Person 3" },
		]);
	});

	it("answers published projects that have a page, with their path", async () => {
		const { projects } = await answer("pixel");

		expect(projects).toEqual([
			{
				href: "/tools/pixel-editor",
				id: id(32),
				logo: "https://img.test/pixel.png",
				name: "Pixel Editor",
				stars: 42,
			},
			{ href: "/skills/pixel-kit", id: id(33), logo: null, name: "Pixel Kit" },
			{ href: "/mcp/pixel-lab", id: id(34), logo: null, name: "Pixel Lab" },
		]);
	});

	it("finds posts that hold the query inside a word when no word matches", async () => {
		const result = await answer("ixel sha");

		expect(result.posts.map((row) => row.id)).toEqual([id(3)]);
	});

	it("answers from the body match while the text index is down", async () => {
		state.textFail = true;
		const { result, lines } = await withLoggedErrors(() =>
			quickSearch("pixel")
		);
		const body = (await result.json()) as QuickSearchResult;

		expect(result.status).toBe(200);
		expect(body.posts).toHaveLength(3);
		expect(lines.join("\n")).not.toContain("pixel");
	});

	it("answers the other groups when one group fails, and logs no query", async () => {
		state.peopleFail = true;
		const { result, lines } = await withLoggedErrors(() =>
			quickSearch("pixel secret words")
		);
		const body = (await result.json()) as QuickSearchResult;

		expect(result.status).toBe(200);
		expect(body.people).toEqual([]);
		expect(body.projects.length).toBeGreaterThan(0);
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain("quick search of people failed");
		expect(lines[0]).not.toContain("secret");
	});

	it("answers 429 with the search limit once a visitor searched too often", async () => {
		session.viewer = null;
		await expectAllPass(KEYWORD_SEARCH_PER_MINUTE, () => quickSearch("pixel"));

		const limited = await expectLimitAnswer(
			await quickSearch("pixel"),
			"rate_limit",
			60
		);
		expect(limited.error).toBe(SEARCH_LIMIT_MESSAGES.rate_limit);

		// Another address has its own limit.
		expect((await quickSearch("pixel", "203.0.113.8")).status).toBe(200);
	});
});
