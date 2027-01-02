import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import {
	CONTINUE_NEW_MIN,
	READING_KEEP_MS,
	type ReadingAnswer,
	type ReadingSince,
} from "@updatenight/types";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	appWithViewer,
	jsonInit,
	signedInGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";

// GET and PUT /api/feed/reading, and what is new since (#720), through
// in-memory stores.

const places = memoryModel([]);
const posts = memoryModel([]);
const reports = memoryModel([]);

let viewer: Viewer = null;

mock.module("@updatenight/auth", () => ({ auth: {} }));
mock.module("../middleware/guards.ts", () => signedInGuards(() => viewer));
mock.module("@updatenight/db", () => ({
	CommunityPost: posts,
	connectMongo: () => Promise.resolve(),
	FeedReading: places,
	Report: reports,
}));

const { feedReading } = await import("./feed-reading.ts");
const app = appWithViewer("/feed/reading", feedReading, () => viewer);

const READER = "user-petra";
const OTHER = "user-joost";
const id = (n: number) => n.toString(16).padStart(24, "0");
const NOW = Date.now();
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);
const mark = (n: number, minutes: number) => ({
	at: minutesAgo(minutes).toISOString(),
	id: id(n),
});

function addPost(n: number, minutes: number, extra: Doc = {}) {
	posts.rows.push({
		_id: id(n),
		authorId: OTHER,
		createdAt: minutesAgo(minutes),
		deletedAt: null,
		ownerPublic: true,
		status: "published",
		type: "discussion",
		...extra,
	});
}

const put = (input: unknown) =>
	app.request("/feed/reading", jsonInit("PUT", input));

async function kept(tab = "recent") {
	const answer = await app.request(`/feed/reading?tab=${tab}`);
	expect(answer.status).toBe(200);
	return ((await answer.json()) as ReadingAnswer).place;
}

async function since(newest: number, stopped: number): Promise<ReadingSince> {
	const query = new URLSearchParams({
		newest: minutesAgo(newest).toISOString(),
		stopped: minutesAgo(stopped).toISOString(),
	});
	const answer = await app.request(`/feed/reading/since?${query}`);
	expect(answer.status).toBe(200);
	return (await answer.json()) as ReadingSince;
}

beforeEach(() => {
	for (const store of [places, posts, reports]) {
		store.rows.length = 0;
	}
	viewer = { id: READER };
});

describe("the place on the account", () => {
	it("is empty at first and comes back as it was kept", async () => {
		expect(await kept()).toBeNull();
		const marks = { newest: mark(1, 10), stopped: mark(2, 90) };
		const answer = await put({ ...marks, ago: 0, tab: "recent" });
		expect(answer.status).toBe(200);
		expect(((await answer.json()) as ReadingAnswer).place).toEqual(marks);
		expect(await kept()).toEqual(marks);
	});

	it("is one for each tab and each account", async () => {
		const marks = { newest: mark(1, 10), stopped: mark(2, 90) };
		await put({ ...marks, ago: 0, tab: "recent" });
		expect(await kept("following")).toBeNull();
		viewer = { id: OTHER };
		expect(await kept()).toBeNull();
	});

	it("keeps the later one of two devices", async () => {
		const phone = { newest: mark(1, 10), stopped: mark(2, 90) };
		const laptop = { newest: mark(3, 60), stopped: mark(4, 200) };
		await put({ ...phone, ago: 1000, tab: "recent" });
		// Read an hour ago, sent only now.
		const late = await put({ ...laptop, ago: 3_600_000, tab: "recent" });
		expect(((await late.json()) as ReadingAnswer).place).toEqual(phone);
		await put({ ...laptop, ago: 0, tab: "recent" });
		expect(await kept()).toEqual(laptop);
		expect(places.rows).toHaveLength(1);
	});

	it("is gone after the days it is kept", async () => {
		const marks = { newest: mark(1, 10), stopped: mark(2, 90) };
		await put({ ...marks, ago: 0, tab: "recent" });
		for (const row of places.rows) {
			row.readAt = new Date(Date.now() - READING_KEEP_MS - 1000);
		}
		expect(await kept()).toBeNull();
	});

	it("needs an account, a tab in time order and real marks", async () => {
		const marks = { newest: mark(1, 10), stopped: mark(2, 90) };
		for (const tab of ["for-you", "trending"]) {
			expect((await put({ ...marks, ago: 0, tab })).status).toBe(400);
		}
		const bad = { at: "yesterday", id: "x" };
		const input = { ...marks, ago: 0, stopped: bad, tab: "recent" };
		expect((await put(input)).status).toBe(400);
		viewer = null;
		expect((await put({ ...marks, ago: 0, tab: "recent" })).status).toBe(401);
		const answer = await app.request("/feed/reading?tab=recent");
		expect(answer.status).toBe(401);
	});
});

describe("what came into Recent since", () => {
	it("counts the new posts by others, as far as the button needs", async () => {
		for (let n = 1; n <= CONTINUE_NEW_MIN + 3; n++) {
			addPost(n, n);
		}
		addPost(50, 60);
		expect((await since(3.5, 60)).count).toBe(3);
		expect((await since(60, 60)).count).toBe(CONTINUE_NEW_MIN);
	});

	it("leaves out own posts, replies, hidden and reported ones", async () => {
		addPost(1, 1, { authorId: READER });
		addPost(2, 2, { type: "reply" });
		addPost(3, 3, { status: "hidden" });
		addPost(4, 4);
		reports.rows.push({
			reporterId: READER,
			targetId: id(4),
			targetType: "post",
		});
		addPost(5, 5);
		addPost(9, 60);
		expect((await since(50, 60)).count).toBe(1);
	});

	it("goes to the post itself, with how many stand above it", async () => {
		addPost(1, 1);
		addPost(2, 2, { authorId: READER });
		addPost(3, 30);
		addPost(4, 40);
		const answer = await since(30, 30);
		expect(answer.stopped).toEqual(mark(3, 30));
		expect(answer.above).toBe(2);
	});

	it("goes to the next older post by others when that one is gone", async () => {
		addPost(1, 1);
		addPost(3, 31, { authorId: READER });
		addPost(4, 40);
		expect((await since(30, 30)).stopped).toEqual(mark(4, 40));
	});

	it("has nowhere to go when nothing that old is left", async () => {
		addPost(1, 1);
		const answer = await since(30, 30);
		expect(answer).toEqual({ above: 0, count: 1, stopped: null });
	});

	it("answers a visitor too", async () => {
		viewer = null;
		addPost(1, 1);
		addPost(2, 30);
		const answer = await since(30, 30);
		expect(answer).toEqual({ above: 1, count: 1, stopped: mark(2, 30) });
	});
});
