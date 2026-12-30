import { describe, expect, test } from "bun:test";
import { UNSORTED } from "./folder-address";
import {
	inFolder,
	NO_PAGE_COUNTS,
	pagesIn,
	toPageCounts,
	withoutFolder,
	withoutPage,
} from "./folder-counts";

const COUNTS = toPageCounts({
	folders: [
		{ _id: "a1", itemCount: 2, name: "Work" },
		{ _id: "b2", itemCount: 0, name: "Later" },
	],
	unfiledCount: 3,
});

describe("how many saved pages the folders hold", () => {
	test("is read from the answer of the server", () => {
		expect(pagesIn(COUNTS, "a1")).toBe(2);
		expect(pagesIn(COUNTS, "b2")).toBe(0);
		expect(pagesIn(COUNTS, UNSORTED)).toBe(3);
		expect(pagesIn(COUNTS, null)).toBe(5);
	});

	test("is nothing for an answer without counts", () => {
		expect(toPageCounts({})).toEqual(NO_PAGE_COUNTS);
		expect(toPageCounts(null)).toEqual(NO_PAGE_COUNTS);
		expect(pagesIn(NO_PAGE_COUNTS, "a1")).toBe(0);
	});

	test("goes down with a deleted page, and never under zero", () => {
		expect(pagesIn(withoutPage(COUNTS, "a1"), "a1")).toBe(1);
		expect(pagesIn(withoutPage(COUNTS, null), UNSORTED)).toBe(2);
		expect(pagesIn(withoutPage(COUNTS, "gone"), UNSORTED)).toBe(2);
		expect(pagesIn(withoutPage(COUNTS, "b2"), "b2")).toBe(0);
		expect(pagesIn(withoutPage(NO_PAGE_COUNTS, null), UNSORTED)).toBe(0);
	});

	test("moves the pages of a deleted folder to those in none", () => {
		const after = withoutFolder(COUNTS, "a1");
		expect(pagesIn(after, "a1")).toBe(0);
		expect(pagesIn(after, UNSORTED)).toBe(5);
		expect(pagesIn(after, null)).toBe(5);
	});
});

test("a page is listed in its own folder, or among those in none", () => {
	const filed = { folder: { _id: "a1", name: "Work" } };
	const loose = { folder: null };
	const places = [null, "a1", "b2", UNSORTED];
	expect(places.filter((place) => inFolder(filed, place))).toEqual([
		null,
		"a1",
	]);
	expect(places.filter((place) => inFolder(loose, place))).toEqual([
		null,
		UNSORTED,
	]);
});
