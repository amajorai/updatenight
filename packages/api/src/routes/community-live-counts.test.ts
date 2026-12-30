import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
} from "bun:test";
import { MAX_COUNT_KEYS, parseCountKeys } from "../lib/live-counts.ts";
import {
	clearLiveCountsCache,
	countsKeeper,
	forgetLiveCounts,
	keptCounts,
	LIVE_COUNTS_CACHE_MS,
} from "../lib/live-counts-cache.ts";
import {
	calls,
	id,
	NOW,
	POST_ID,
	resetCommunityFixtures,
	results,
	send,
	session,
	signedIn,
} from "./community-public.fixtures.ts";

const STORY = "66db00000000000000000101";
const TOOL = "66db00000000000000000102";
const GONE = "66db00000000000000000103";
const ASK = `/live-counts?ids=post:${POST_ID},news:${STORY},entry:${TOOL},post:${GONE}`;

beforeAll(() => {
	setSystemTime(NOW);
});

afterAll(() => {
	setSystemTime();
});

beforeEach(() => {
	setSystemTime(NOW);
	resetCommunityFixtures();
	clearLiveCountsCache();
	results["CommunityPost.find"] = [
		{ _id: id(POST_ID), likeCount: 12, replyCount: 3 },
	];
	results["CommunityPost.aggregate"] = [
		{ _id: { itemId: STORY, itemType: "news" }, count: 2 },
	];
	results["ItemReaction.find"] = [
		{ itemId: STORY, itemType: "news", likeCount: 5 },
	];
});

describe("the live counts of the rows on screen", () => {
	it("reads real ids once each, and never more than the limit", () => {
		expect(
			parseCountKeys(
				`post:${POST_ID},news:${STORY},post:${POST_ID},user:${STORY},entry:nope`
			).map(({ key }) => key)
		).toEqual([`post:${POST_ID}`, `news:${STORY}`]);
		const many = Array.from(
			{ length: MAX_COUNT_KEYS + 5 },
			(_, index) => `post:${index.toString(16).padStart(24, "0")}`
		);
		expect(parseCountKeys(many.join(","))).toHaveLength(MAX_COUNT_KEYS);
	});

	it("answers posts, stories and entries together, and leaves out a post that is gone", async () => {
		const response = await send("GET", ASK);

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(await response.json()).toEqual({
			items: {
				[`post:${POST_ID}`]: { likeCount: 12, replyCount: 3 },
				[`news:${STORY}`]: { likeCount: 5, replyCount: 2 },
				[`entry:${TOOL}`]: { likeCount: 0, replyCount: 0 },
			},
		});
		// Hidden and deleted posts never give a count away.
		expect(calls["CommunityPost.find"]?.[0]?.[0]).toEqual({
			_id: { $in: [POST_ID, GONE] },
			deletedAt: null,
			status: "published",
		});
	});

	it("asks the database about a row once in a few seconds, however many readers ask", async () => {
		await send("GET", ASK);
		const again = await send("GET", ASK);
		expect(Object.keys((await again.json()).items)).toHaveLength(3);
		expect(calls["CommunityPost.find"]).toHaveLength(1);
		expect(calls["ItemReaction.find"]).toHaveLength(1);

		setSystemTime(new Date(NOW.getTime() + LIVE_COUNTS_CACHE_MS));
		results["CommunityPost.find"] = [
			{ _id: id(POST_ID), likeCount: 13, replyCount: 3 },
		];
		const later = await (await send("GET", ASK)).json();
		expect(later.items[`post:${POST_ID}`].likeCount).toBe(13);
		expect(calls["CommunityPost.find"]).toHaveLength(2);
	});

	it("counts a like at once for whoever loads the page again", async () => {
		session.viewer = signedIn;
		await send("GET", ASK);

		results["CommunityPost.findOne"] = { likedBy: [] };
		results["CommunityPost.findOneAndUpdate"] = { likedBy: ["user-1"] };
		await send("POST", `/feed/${POST_ID}/like`);
		results["CommunityPost.find"] = [
			{ _id: id(POST_ID), likeCount: 13, replyCount: 3 },
		];
		results["News.exists"] = { _id: id(STORY) };
		results["ItemReaction.findOneAndUpdate"] = { likedBy: ["user-1"] };
		await send("POST", `/items/news/${STORY}/like`);
		results["ItemReaction.find"] = [
			{ itemId: STORY, itemType: "news", likeCount: 6 },
		];

		const { items } = await (await send("GET", ASK)).json();
		expect(items[`post:${POST_ID}`].likeCount).toBe(13);
		expect(items[`news:${STORY}`].likeCount).toBe(6);
	});

	it("does not keep counts that were read before a like", () => {
		const key = `post:${POST_ID}`;
		const keep = countsKeeper();
		forgetLiveCounts(key);
		keep([[key, { likeCount: 12, replyCount: 3 }]]);
		expect(keptCounts(key)).toBeUndefined();

		countsKeeper()([[key, { likeCount: 13, replyCount: 3 }]]);
		expect(keptCounts(key)?.likeCount).toBe(13);
	});

	it("touches no database for ids that name nothing", async () => {
		const response = await send("GET", "/live-counts?ids=post:nope");
		expect(await response.json()).toEqual({ items: {} });
		expect(calls["CommunityPost.find"]).toBeUndefined();
		expect(calls["ItemReaction.find"]).toBeUndefined();
	});
});
