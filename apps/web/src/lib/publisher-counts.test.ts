import { describe, expect, test } from "bun:test";
import {
	publisherCountLabels,
	STORIES_PAGE_SIZE,
	storiesHref,
	storyCountLabel,
	storyPages,
} from "./publisher-counts";

describe("publisher counts", () => {
	test("stories fill pages of 24", () => {
		expect(STORIES_PAGE_SIZE).toBe(24);
		expect(storyPages(0)).toBe(0);
		expect(storyPages(1)).toBe(1);
		expect(storyPages(24)).toBe(1);
		expect(storyPages(25)).toBe(2);
		expect(storyPages(103)).toBe(5);
		expect(storyPages(-3)).toBe(0);
	});

	test("page 1 is the plain profile, later pages carry ?page=", () => {
		expect(storiesHref("techcrunch", 1)).toBe("/publishers/techcrunch");
		expect(storiesHref("techcrunch", 3)).toBe("/publishers/techcrunch?page=3");
		expect(storiesHref("a b", 2)).toBe("/publishers/a%20b?page=2");
	});

	test("the meta line counts entries, then stories, in the right forms", () => {
		expect(publisherCountLabels(3, 103)).toEqual(["3 entries", "103 stories"]);
		expect(publisherCountLabels(1, 1)).toEqual(["1 entry", "1 story"]);
		expect(publisherCountLabels(2, 0)).toEqual(["2 entries"]);
		expect(publisherCountLabels(0, 0)).toEqual(["0 entries"]);
		expect(publisherCountLabels(0, 1200)).toEqual(["1,200 stories"]);
	});

	test("the story count of an outlet card", () => {
		expect(storyCountLabel(1)).toBe("1 story");
		expect(storyCountLabel(42)).toBe("42 stories");
	});
});
