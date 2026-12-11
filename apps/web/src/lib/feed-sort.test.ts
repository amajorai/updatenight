import { describe, expect, test } from "bun:test";
import { feedSort, feedTabs, hasSetForYou, postsSort } from "./feed-sort";

const pick = {
	id: "cursor",
	kind: "entry",
	name: "Cursor",
	pickedAt: "2026-12-01T00:00:00.000Z",
} as never;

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
		expect(feedSort(undefined, false)).toBe("recent");
	});

	test("opens on For you once it is set", () => {
		expect(feedSort(undefined, true)).toBe("for-you");
	});

	test("keeps the tab the address names", () => {
		expect(feedSort("recent", true)).toBe("recent");
		expect(feedSort("trending", false)).toBe("trending");
		expect(feedSort("for-you", false)).toBe("for-you");
		expect(feedSort("other", false)).toBe("recent");
	});
});

describe("feedTabs", () => {
	test("puts For you first once it is set, Trending always second", () => {
		expect(feedTabs(false).map((tab) => tab.label)).toEqual([
			"Recent",
			"Trending",
			"For you",
		]);
		expect(feedTabs(true).map((tab) => tab.label)).toEqual([
			"For you",
			"Trending",
			"Recent",
		]);
	});
});

describe("postsSort", () => {
	test("asks the posts API for the busiest posts on For you and Trending", () => {
		expect(postsSort("recent")).toBe("recent");
		expect(postsSort("for-you")).toBe("trending");
		expect(postsSort("trending")).toBe("trending");
	});
});
