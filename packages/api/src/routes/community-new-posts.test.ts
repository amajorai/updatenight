import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
} from "bun:test";
import {
	clearNewPostsCache,
	distinctAuthors,
	NEW_POSTS_MAX,
} from "../lib/new-posts.ts";
import {
	calls,
	findLog,
	NOW,
	resetCommunityFixtures,
	results,
	send,
	session,
	signedIn,
	storedPost,
} from "./community-public.fixtures.ts";

beforeAll(() => {
	setSystemTime(NOW);
});

afterAll(() => {
	setSystemTime();
});

beforeEach(() => {
	resetCommunityFixtures();
	clearNewPostsCache();
});

const SINCE = "2026-06-01T11:58:00.000Z";
const FEED_FILTER = {
	status: "published",
	ownerPublic: true,
	type: { $ne: "reply" },
	deletedAt: null,
};

const row = (authorHandle: string, authorName = authorHandle) => ({
	authorHandle,
	authorName,
});

describe("new posts count", () => {
	it("counts the feed posts written after `since`, capped, with up to three authors", async () => {
		results["CommunityPost.countDocuments"] = 5;
		results["CommunityPost.find"] = [
			row("ana", "Ana"),
			row("ana", "Ana"),
			row("bo", "Bo"),
			row("cy", "Cy"),
			row("di", "Di"),
		];
		const response = await send("GET", `/feed/new?since=${SINCE}`);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body).toEqual({
			authors: [
				{ handle: "ana", name: "Ana" },
				{ handle: "bo", name: "Bo" },
				{ handle: "cy", name: "Cy" },
			],
			count: 5,
			now: NOW.toISOString(),
		});
		const [filter, options] = calls["CommunityPost.countDocuments"]?.[0] ?? [];
		expect(filter).toEqual({
			...FEED_FILTER,
			createdAt: { $gt: new Date(SINCE) },
		});
		expect(options).toEqual({ limit: NEW_POSTS_MAX + 1 });
		expect(findLog.sort).toEqual({ createdAt: -1 });
		expect(findLog.select).toBe("authorHandle authorName");
	});

	it("reads no authors when nothing is new", async () => {
		results["CommunityPost.countDocuments"] = 0;
		const response = await send("GET", `/feed/new?since=${SINCE}`);

		expect(await response.json()).toMatchObject({ authors: [], count: 0 });
		expect(calls["CommunityPost.find"]).toBeUndefined();
	});

	it("lets browsers keep the answer briefly, shared only for visitors", async () => {
		results["CommunityPost.countDocuments"] = 0;
		const visitor = await send("GET", `/feed/new?since=${SINCE}`);
		expect(visitor.headers.get("Cache-Control")).toBe("public, max-age=15");

		session.viewer = signedIn;
		const member = await send("GET", `/feed/new?since=${SINCE}`);
		expect(member.headers.get("Cache-Control")).toBe("private, max-age=15");
	});

	it("answers the same question from memory for a few seconds", async () => {
		results["CommunityPost.countDocuments"] = 2;
		results["CommunityPost.find"] = [row("ana")];
		await send("GET", `/feed/new?since=${SINCE}`);
		const again = await send("GET", `/feed/new?since=${SINCE}`);

		expect(await again.json()).toMatchObject({ count: 2 });
		expect(calls["CommunityPost.countDocuments"]).toHaveLength(1);

		setSystemTime(new Date(NOW.getTime() + 11_000));
		await send("GET", `/feed/new?since=${SINCE}`);
		setSystemTime(NOW);
		expect(calls["CommunityPost.countDocuments"]).toHaveLength(2);
	});

	it("turns away a missing or broken time", async () => {
		expect((await send("GET", "/feed/new")).status).toBe(400);
		expect((await send("GET", "/feed/new?since=yesterday")).status).toBe(400);
		expect(calls["CommunityPost.countDocuments"]).toBeUndefined();
	});
});

describe("feed since", () => {
	it("starts at a kept place with `until`", async () => {
		results["CommunityPost.find"] = [storedPost];
		results["CommunityPost.countDocuments"] = 1;
		const response = await send("GET", `/feed?sort=recent&until=${SINCE}`);

		expect(response.status).toBe(200);
		expect(calls["CommunityPost.find"]?.[0]?.[0]).toEqual({
			...FEED_FILTER,
			createdAt: { $lte: new Date(SINCE) },
		});
	});

	it("lists only the posts written after `since`", async () => {
		results["CommunityPost.find"] = [storedPost];
		results["CommunityPost.countDocuments"] = 1;
		const response = await send(
			"GET",
			`/feed?sort=recent&limit=30&since=${SINCE}`
		);

		expect(response.status).toBe(200);
		expect(calls["CommunityPost.find"]?.[0]?.[0]).toEqual({
			...FEED_FILTER,
			createdAt: { $gt: new Date(SINCE) },
		});
	});
});

describe("distinctAuthors", () => {
	it("keeps each person once, newest first, and skips rows with no handle", () => {
		expect(
			distinctAuthors(
				[row(""), row("ana"), row("bo"), row("ana"), row("cy")],
				2
			)
		).toEqual([
			{ handle: "ana", name: "ana" },
			{ handle: "bo", name: "bo" },
		]);
	});
});
