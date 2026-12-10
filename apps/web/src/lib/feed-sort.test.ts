import { describe, expect, test } from "bun:test";
import { feedSort, feedTabs, hasSetForYou } from "./feed-sort";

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
		expect(feedSort(undefined, true)).toBe("trending");
	});

	test("keeps the tab the address names", () => {
		expect(feedSort("recent", true)).toBe("recent");
		expect(feedSort("trending", false)).toBe("trending");
		expect(feedSort("other", false)).toBe("recent");
	});
});

describe("feedTabs", () => {
	test("puts For you first once it is set", () => {
		expect(feedTabs(false).map((tab) => tab.label)).toEqual([
			"Recent",
			"For you",
		]);
		expect(feedTabs(true).map((tab) => tab.label)).toEqual([
			"For you",
			"Recent",
		]);
	});
});
