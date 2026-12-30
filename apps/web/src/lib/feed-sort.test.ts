import { describe, expect, test } from "bun:test";
import {
	feedSort,
	feedTabs,
	hasSetForYou,
	isFeedSort,
	listsPosts,
	postsSort,
	trendingShown,
} from "./feed-sort";

const pick = {
	id: "cursor",
	kind: "entry",
	name: "Cursor",
	pickedAt: "2026-12-01T00:00:00.000Z",
} as never;

const labels = (tabs: { label: string }[]) => tabs.map((tab) => tab.label);

describe("hasSetForYou", () => {
	test("is false before any pick or a finished onboarding", () => {
		expect(hasSetForYou({ completedAt: null, picks: [] })).toBe(false);
	});

	test("is true with a pick or a finished onboarding", () => {
		expect(hasSetForYou({ completedAt: null, picks: [pick] })).toBe(true);
		expect(
			hasSetForYou({ completedAt: "2026-12-01T00:00:00.000Z", picks: [] })
		).toBe(true);
	});
});

describe("feedSort", () => {
	test("opens on Recent until For you is set", () => {
		expect(feedSort(undefined, false, true)).toBe("recent");
	});

	test("opens on For you once it is set", () => {
		expect(feedSort(undefined, true, true)).toBe("for-you");
	});

	test("keeps the tab the address names", () => {
		expect(feedSort("recent", true, true)).toBe("recent");
		expect(feedSort("trending", false, true)).toBe("trending");
		expect(feedSort("for-you", false, true)).toBe("for-you");
		expect(feedSort("following", false, false)).toBe("following");
		expect(feedSort("following", true, true)).toBe("following");
		expect(feedSort("other", false, true)).toBe("recent");
	});

	test("sends an old For you link to For you while Trending is hidden", () => {
		expect(feedSort("trending", false, false)).toBe("for-you");
		expect(feedSort("trending", true, false)).toBe("for-you");
		expect(feedSort("for-you", false, false)).toBe("for-you");
	});
});

describe("feedTabs", () => {
	test("puts For you first once it is set, Trending always second", () => {
		expect(labels(feedTabs(false, true, false))).toEqual([
			"Recent",
			"Trending",
			"For you",
		]);
		expect(labels(feedTabs(true, true, false))).toEqual([
			"For you",
			"Trending",
			"Recent",
		]);
	});

	test("leaves Trending out while there is too little to rank", () => {
		expect(labels(feedTabs(false, false, false))).toEqual([
			"Recent",
			"For you",
		]);
		expect(labels(feedTabs(true, false, false))).toEqual(["For you", "Recent"]);
	});

	test("shows Following after the first tab to a signed-in reader", () => {
		expect(labels(feedTabs(false, true, true))).toEqual([
			"Recent",
			"Following",
			"Trending",
			"For you",
		]);
		expect(labels(feedTabs(true, false, true))).toEqual([
			"For you",
			"Following",
			"Recent",
		]);
	});

	test("keeps the old values of Recent and For you", () => {
		expect(feedTabs(true, true, true).map((tab) => tab.value)).toEqual([
			"for-you",
			"following",
			"trending",
			"recent",
		]);
	});
});

describe("trendingShown", () => {
	test("is true only when the API says it is ready", () => {
		expect(trendingShown({ items: [], ready: true })).toBe(true);
		expect(trendingShown({ items: [], ready: false })).toBe(false);
		expect(trendingShown({ items: [] })).toBe(false);
		expect(trendingShown(null)).toBe(false);
		expect(trendingShown("ready")).toBe(false);
	});
});

describe("postsSort", () => {
	test("asks the posts API for the busiest posts on For you and Trending", () => {
		expect(postsSort("recent")).toBe("recent");
		expect(postsSort("for-you")).toBe("trending");
		expect(postsSort("trending")).toBe("trending");
	});

	test("asks for the newest posts behind Following", () => {
		expect(postsSort("following")).toBe("recent");
	});
});

describe("isFeedSort", () => {
	test("knows the tabs and nothing else", () => {
		expect(
			["recent", "for-you", "trending", "following"].every(isFeedSort)
		).toBe(true);
		expect(isFeedSort("other")).toBe(false);
	});
});

describe("listsPosts", () => {
	test("is false for the tabs that read their own rows", () => {
		expect(listsPosts("recent")).toBe(true);
		expect(listsPosts("for-you")).toBe(true);
		expect(listsPosts("trending")).toBe(false);
		expect(listsPosts("following")).toBe(false);
	});
});
