import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import type { FollowingGroup, FollowTopicRef } from "@updatenight/types";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	appWithViewer,
	signedInGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";

// Followed topics in GET /api/feed/following, through in-memory stores.

const brands = memoryModel([]);
const entries = memoryModel([]);
const follows = memoryModel([]);
const news = memoryModel([]);
const posts = memoryModel([]);
const profiles = memoryModel([]);
const reports = memoryModel([]);
const stores = [brands, entries, follows, news, posts, profiles, reports];

let viewer: Viewer = null;

mock.module("@updatenight/auth", () => ({ auth: {} }));
mock.module("../middleware/guards.ts", () => signedInGuards(() => viewer));
mock.module("@updatenight/db", () => ({
	Brand: brands,
	BuilderProfile: profiles,
	CommunityPost: posts,
	client: {
		db: () => ({
			collection: () => ({
				find: () => ({ toArray: () => Promise.resolve([]) }),
			}),
		}),
	},
	connectMongo: () => Promise.resolve(),
	Entry: entries,
	Follow: follows,
	News: news,
	Report: reports,
}));

const { forYouFeed } = await import("./for-you.ts");
const app = appWithViewer("/feed", forYouFeed, () => viewer);

const READER = "user-reader";
const ADA = "user-ada";
const BOB = "user-bob";
const id = (n: number) => n.toString(16).padStart(24, "0");
const ACME = id(0xa1);
const OTHER = id(0xa2);
// Noon in Singapore yesterday, so the minutes of a test stay on one day.
const NOON =
	Math.floor((Date.now() + 28_800_000) / 86_400_000) * 86_400_000 -
	28_800_000 -
	43_200_000;
const before = (minutes: number) => new Date(NOON - minutes * 60_000);

let sequence = 0x20_00;
function nextId() {
	sequence += 1;
	return id(sequence);
}

function addPost(minutes: number, extra: Doc = {}): string {
	const _id = nextId();
	posts.rows.push({
		_id,
		authorHandle: "ada",
		authorId: ADA,
		authorName: "Ada",
		body: "Shipped",
		createdAt: before(minutes),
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
		...extra,
	});
	return _id;
}

function addEntry(minutes: number, extra: Doc = {}): string {
	const _id = nextId();
	entries.rows.push({
		_id,
		brandId: OTHER,
		categories: [],
		kind: "tool",
		name: `Tool ${minutes}`,
		publishedAt: before(minutes),
		slug: `tool-${_id}`,
		status: "published",
		tags: [],
		...extra,
	});
	return _id;
}

function addStory(minutes: number, extra: Doc = {}): string {
	const _id = nextId();
	news.rows.push({
		_id,
		brandId: OTHER,
		postedAt: before(minutes),
		sourceUrl: "https://byte.example.test/story",
		status: "published",
		title: "Story",
		topics: [],
		...extra,
	});
	return _id;
}

function follow(targetKind: string, targetId: string, followerId = READER) {
	follows.rows.push({
		_id: nextId(),
		createdAt: before(1),
		followerId,
		targetId,
		targetKind,
	});
}

interface Item extends Partial<FollowingGroup> {
	entry?: { _id: string };
	from?: FollowTopicRef;
	post?: { id: string };
	story?: { _id: string };
}

interface Answer {
	following: number;
	items: Item[];
	next: string | null;
}

async function page(query = ""): Promise<Answer> {
	const response = await app.request(`/feed/following${query}`);
	expect(response.status).toBe(200);
	return await response.json();
}

const idOf = (item: Item) =>
	item.post?.id ?? item.entry?._id ?? item.story?._id ?? item.ids?.join("+");

beforeEach(() => {
	for (const store of stores) {
		store.rows.length = 0;
	}
	viewer = { email: "reader@example.test", id: READER, role: "user" };
	for (const [userId, handle] of [
		[ADA, "ada"],
		[BOB, "bob"],
	]) {
		profiles.rows.push({
			_id: nextId(),
			displayName: handle,
			handle,
			isPublic: true,
			userId,
		});
	}
	brands.rows.push(
		{ _id: ACME, name: "Acme", slug: "acme" },
		{ _id: OTHER, name: "Other", slug: "other" }
	);
});

describe("topics in GET /feed/following", () => {
	it("brings the tools, news and posts that carry a followed tag", async () => {
		follow("tag", "ai-agents");
		const tool = addEntry(1, { tags: ["ai-agents"] });
		const story = addStory(2, { topics: ["ai-agents"] });
		const post = addPost(3, { tags: ["ai-agents"] });
		addEntry(4, { tags: ["design"] });
		addStory(5);
		addPost(6, { body: "All about ai-agents" });
		const answer = await page();
		expect(answer.items.map(idOf)).toEqual([tool, story, post]);
		for (const item of answer.items) {
			expect(item.from).toEqual({
				key: "ai-agents",
				kind: "tag",
				name: "#ai-agents",
			});
		}
	});

	it("shows what matches several follows once", async () => {
		follow("publisher", ACME);
		follow("person", ADA);
		follow("tag", "ai-agents");
		follow("tag", "mcp");
		follow("category", "developer-tools");
		const tool = addEntry(1, {
			brandId: ACME,
			categories: ["Developer Tools"],
			tags: ["ai-agents", "mcp"],
		});
		const post = addPost(2, { tags: ["mcp"] });
		const answer = await page();
		expect(answer.items.map(idOf)).toEqual([tool, post]);
		expect(answer.items[1]?.from?.key).toBe("mcp");
		expect(answer.following).toBe(5);
	});

	it("keeps people and publishers on the first page of a big topic", async () => {
		follow("person", ADA);
		follow("publisher", ACME);
		follow("category", "developer-tools");
		for (let n = 0; n < 60; n++) {
			addEntry(n, { categories: ["Developer Tools"] });
		}
		const post = addPost(70);
		const tool = addEntry(80, { brandId: ACME });
		const answer = await page("?limit=10");
		expect(answer.items).toHaveLength(3);
		expect(answer.items[0]).toMatchObject({
			at: expect.any(String),
			itemKind: "entry",
			kind: "group",
			names: ["Tool 0", "Tool 1", "Tool 2"],
			topic: { key: "developer-tools", name: "Developer Tools" },
			total: 60,
		});
		expect(answer.items[0]?.ids).toHaveLength(30);
		expect(answer.items.slice(1).map(idOf)).toEqual([post, tool]);
		expect(answer.next).toBeNull();
	});

	it("repeats and skips nothing over pages", async () => {
		follow("person", ADA);
		follow("tag", "ai-agents");
		for (let n = 0; n < 12; n++) {
			addPost(n * 600);
			addEntry(n * 600 + 5, { tags: ["ai-agents"] });
			addStory(n * 600, { topics: ["ai-agents"] });
		}
		const whole = (await page("?limit=30")).items.map(idOf);
		for (const limit of [1, 2, 5]) {
			const seen: (string | undefined)[] = [];
			let next: string | null = "";
			while (next !== null && seen.length < 100) {
				const answer: Answer = await page(
					`?limit=${limit}${next ? `&after=${next}` : ""}`
				);
				seen.push(...answer.items.map(idOf));
				next = answer.next;
			}
			expect(seen.slice(0, whole.length)).toEqual(whole);
			expect(new Set(seen).size).toBe(seen.length);
		}
	});
});

describe("GET /feed/following/group", () => {
	const open = (kind: string, ids: string) =>
		app.request(`/feed/following/group?kind=${kind}&ids=${ids}`);

	it("gives the rows of a group in its order, without what is gone", async () => {
		const first = addEntry(1);
		const gone = addEntry(2, { status: "draft" });
		const last = addEntry(3);
		const response = await open("entry", [last, gone, first].join(","));
		expect(response.status).toBe(200);
		const { items } = (await response.json()) as Answer;
		expect(items.map(idOf)).toEqual([last, first]);
	});

	it("leaves out a post the reader reported", async () => {
		const shown = addPost(1);
		const reported = addPost(2);
		reports.rows.push({
			_id: nextId(),
			reporterId: READER,
			targetId: reported,
			targetType: "post",
		});
		const response = await open("post", `${shown},${reported}`);
		const { items } = (await response.json()) as Answer;
		expect(items.map(idOf)).toEqual([shown]);
	});

	it("refuses visitors, other kinds and ids that are none", async () => {
		const tool = addEntry(1);
		expect((await open("person", tool)).status).toBe(400);
		expect((await open("entry", "")).status).toBe(400);
		expect((await open("entry", "tool-1")).status).toBe(400);
		viewer = null;
		expect((await open("entry", tool)).status).toBe(401);
	});
});

describe("topics in GET /feed/following/suggestions", () => {
	it("stand next to people and publishers until they are followed", async () => {
		addPost(1);
		for (const row of posts.rows) {
			row.createdAt = new Date();
		}
		follow("tag", "coding-agents", "someone");
		// Also the name of a category, so it is not advised as a tag.
		follow("tag", "ai-agents", "someone");
		follow("category", "developer-tools", "someone");
		const suggested = async () => {
			const response = await app.request("/feed/following/suggestions");
			const { items } = (await response.json()) as {
				items: { key: string }[];
			};
			return items.map((item) => item.key).toSorted();
		};
		expect(await suggested()).toEqual([
			"ada",
			"coding-agents",
			"developer-tools",
		]);
		follow("tag", "coding-agents");
		expect(await suggested()).toEqual(["ada", "developer-tools"]);
	});
});
