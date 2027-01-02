import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	appWithViewer,
	signedInGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";

// GET /api/feed/following and its suggestions, followed page by page through
// in-memory stores.

const brands = memoryModel([]);
const entries = memoryModel([]);
const follows = memoryModel([]);
const members = memoryModel([]);
const news = memoryModel([]);
const posts = memoryModel([]);
const profiles = memoryModel([]);
const reports = memoryModel([]);
const stores = [
	brands,
	entries,
	follows,
	members,
	news,
	posts,
	profiles,
	reports,
];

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
				find: (filter: Doc) => ({
					toArray: () =>
						Promise.resolve(
							members.rows.filter((row) => row.userId === filter.userId)
						),
				}),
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
const BYTE = id(0xa2);
const NOW = Date.now();
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

let sequence = 0x10_00;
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
		createdAt: minutesAgo(minutes),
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
	return `post:${_id}`;
}

function addEntry(minutes: number, extra: Doc = {}): string {
	const _id = nextId();
	entries.rows.push({
		_id,
		brandId: ACME,
		categories: [],
		kind: "tool",
		name: "Tool",
		publishedAt: minutesAgo(minutes),
		slug: `tool-${_id}`,
		status: "published",
		...extra,
	});
	return `entry:${_id}`;
}

function addStory(minutes: number, extra: Doc = {}): string {
	const _id = nextId();
	news.rows.push({
		_id,
		brandId: BYTE,
		postedAt: minutesAgo(minutes),
		sourceUrl: "https://byte.example.test/story",
		status: "published",
		title: "Story",
		...extra,
	});
	return `news:${_id}`;
}

function follow(targetKind: string, targetId: string, followerId = READER) {
	follows.rows.push({
		_id: nextId(),
		createdAt: minutesAgo(1),
		followerId,
		targetId,
		targetKind,
	});
}

interface Answer {
	following: number;
	items: {
		entry?: { _id: string; brand?: { name: string } };
		kind: string;
		post?: { id: string };
		story?: { _id: string; outlet?: { name: string } };
	}[];
	next: string | null;
}

async function page(query = "") {
	const response = await app.request(`/feed/following${query}`);
	expect(response.status).toBe(200);
	return (await response.json()) as Answer;
}

const keys = (answer: Answer) =>
	answer.items.map(
		(item) =>
			`${item.kind}:${item.post?.id ?? item.entry?._id ?? item.story?._id}`
	);

/** Every page to the end, with `between` run after each one. */
async function readAll(limit: number, between: () => void = () => undefined) {
	const seen: string[] = [];
	let after = "";
	for (let turn = 0; turn < 100; turn++) {
		const answer = await page(`?limit=${limit}${after}`);
		seen.push(...keys(answer));
		if (!answer.next) {
			return seen;
		}
		after = `&after=${answer.next}`;
		between();
	}
	throw new Error("The pages never end");
}

beforeEach(() => {
	for (const store of stores) {
		store.rows.length = 0;
	}
	viewer = { email: "reader@example.test", id: READER, role: "user" };
	profiles.rows.push(
		{
			_id: nextId(),
			displayName: "Ada",
			handle: "ada",
			headline: "Maker",
			isPublic: true,
			userId: ADA,
		},
		{
			_id: nextId(),
			displayName: "Bob",
			handle: "bob",
			isPublic: true,
			userId: BOB,
		}
	);
	brands.rows.push(
		{ _id: ACME, name: "Acme", slug: "acme" },
		{ _id: BYTE, name: "Byte", outletKey: "byte.example.test", slug: "byte" }
	);
});

describe("GET /feed/following", () => {
	it("is for signed-in people only", async () => {
		viewer = null;
		expect((await app.request("/feed/following")).status).toBe(401);
	});

	it("refuses a cursor that is not one", async () => {
		for (const after of ["", "2", "1-reply-000000000000000000000001"]) {
			const response = await app.request(`/feed/following?after=${after}`);
			expect(response.status).toBe(400);
		}
	});

	it("is empty, and says so, for a person who follows no one", async () => {
		addPost(1);
		expect(await page()).toEqual({ following: 0, items: [], next: null });
	});

	it("starts at a kept place with `until`, and pages on from there", async () => {
		follow("person", ADA);
		follow("publisher", ACME);
		addPost(1);
		const at = addEntry(20);
		const below = addPost(30);
		const until = encodeURIComponent(minutesAgo(20).toISOString());
		const answer = await page(`?limit=1&until=${until}`);
		expect(keys(answer)).toEqual([at]);
		const next = await page(`?limit=1&after=${answer.next}`);
		expect(keys(next)).toEqual([below]);
	});

	it("mixes posts, entries and news of who is followed, newest first", async () => {
		follow("person", ADA);
		follow("publisher", ACME);
		follow("publisher", BYTE);
		const story = addStory(3);
		const post = addPost(1);
		const entry = addEntry(2);
		addPost(0, { authorId: BOB });
		addEntry(0, { brandId: id(0xff) });
		const answer = await page();
		expect(keys(answer)).toEqual([post, entry, story]);
		expect(answer.following).toBe(3);
		expect(answer.items[1]?.entry?.brand?.name).toBe("Acme");
		expect(answer.items[2]?.story?.outlet?.name).toBe("Byte");
	});

	it("leaves out what the other feeds leave out", async () => {
		follow("person", ADA);
		follow("publisher", ACME);
		follow("publisher", BYTE);
		const shown = addPost(9);
		const reported = addPost(1);
		reports.rows.push({
			_id: nextId(),
			reporterId: READER,
			targetId: reported.slice("post:".length),
			targetType: "post",
		});
		addPost(2, { deletedAt: minutesAgo(1) });
		addPost(3, { status: "hidden" });
		addPost(4, { ownerPublic: false });
		addPost(5, { replyToId: id(1), type: "reply" });
		addEntry(1, { status: "draft" });
		addEntry(2, { kind: "component" });
		addEntry(3, { publishedAt: undefined });
		addStory(1, { status: "draft" });
		expect(keys(await page())).toEqual([shown]);
	});

	it("gives every row once over pages, also with rows of the same moment", async () => {
		follow("person", ADA);
		follow("publisher", ACME);
		follow("publisher", BYTE);
		const all: string[] = [];
		for (let n = 0; n < 9; n++) {
			// Three moments, with three rows of each kind at each of them.
			const minutes = Math.floor(n / 3);
			all.push(addPost(minutes), addEntry(minutes), addStory(minutes));
		}
		const whole = keys(await page("?limit=30"));
		expect(whole.toSorted()).toEqual(all.toSorted());
		for (const limit of [1, 2, 4, 5, 7]) {
			expect(await readAll(limit)).toEqual(whole);
		}
	});

	it("repeats and skips nothing when rows arrive or go between pages", async () => {
		follow("person", ADA);
		follow("publisher", ACME);
		for (let n = 1; n <= 6; n++) {
			addPost(n);
			addEntry(n);
		}
		const before = keys(await page("?limit=30"));
		const seen = await readAll(3, () => {
			addPost(0);
			// The first row was read already; it goes.
			posts.rows.splice(0, 1);
		});
		expect(new Set(seen).size).toBe(seen.length);
		const left = new Set(posts.rows.map((row) => `post:${row._id}`));
		for (const key of before) {
			if (key.startsWith("entry:") || left.has(key)) {
				expect(seen).toContain(key);
			}
		}
	});

	it("ends on a page that is exactly full", async () => {
		follow("person", ADA);
		addPost(1);
		addPost(2);
		const answer = await page("?limit=2");
		expect(answer.items).toHaveLength(2);
		expect(answer.next).toBeNull();
	});
});

describe("GET /feed/following/suggestions", () => {
	async function suggestions() {
		const response = await app.request("/feed/following/suggestions");
		expect(response.status).toBe(200);
		const { items } = (await response.json()) as {
			items: { followers: number; key: string; kind: string }[];
		};
		return items;
	}

	it("is for signed-in people only", async () => {
		viewer = null;
		const response = await app.request("/feed/following/suggestions");
		expect(response.status).toBe(401);
	});

	it("suggests followed and active people and publishers", async () => {
		addPost(1);
		addStory(1);
		follow("person", BOB, "someone");
		follow("publisher", ACME, "someone");
		expect(await suggestions()).toMatchObject([
			{ followers: 1, key: "bob", kind: "person" },
			{ followers: 1, key: "acme", kind: "publisher" },
			{ followers: 0, key: "ada", kind: "person" },
			{ followers: 0, key: "byte", kind: "publisher" },
		]);
	});

	it("leaves out the person, their team, who they follow and private profiles", async () => {
		profiles.rows.push({
			_id: nextId(),
			displayName: "Hidden",
			handle: "hidden",
			isPublic: false,
			userId: "user-hidden",
		});
		follow("person", "user-hidden", "someone");
		follow("person", READER, "someone");
		follow("person", ADA);
		addPost(1);
		addEntry(1);
		addStory(1);
		members.rows.push({ organizationId: "team-1", userId: READER });
		for (const brand of brands.rows) {
			if (brand._id === ACME) {
				brand.orgId = "team-1";
			}
		}
		expect((await suggestions()).map((item) => item.key)).toEqual(["byte"]);
	});

	it("is empty with nothing to count", async () => {
		expect(await suggestions()).toEqual([]);
	});
});
