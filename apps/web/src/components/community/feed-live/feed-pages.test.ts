import { describe, expect, test } from "bun:test";
import type { NewsStory } from "@/src/components/news/news-card";
import {
	neverLoaded,
	newsFromTop,
	nextPages,
	withFreshTop,
	withServerPage,
} from "./feed-pages";
import { firstPage } from "./use-feed-return";

interface Row {
	id: string;
	likes?: number;
}

const SIZE = 3;
const keyOf = (row: Row) => row.id;
const rows = (...ids: string[]): Row[] => ids.map((id) => ({ id }));
const idsOf = ({ items }: { items: Row[] }) => items.map(keyOf);

const TWO_PAGES = {
	items: rows("a", "b", "c", "d", "e", "f"),
	more: true,
	page: 2,
};

describe("the first page of the feed arrives again", () => {
	test("a new post goes on top and the pages below stay", () => {
		const next = withFreshTop(TWO_PAGES, rows("new", "a", "b"), SIZE, keyOf);
		expect(idsOf(next)).toEqual(["new", "a", "b", "c", "d", "e", "f"]);
		expect(next.page).toBe(2);
		expect(next.more).toBe(true);
	});

	test("a row it has again shows as it is now", () => {
		const fresh = [{ id: "a", likes: 4 }, ...rows("b", "c")];
		const next = withFreshTop(TWO_PAGES, fresh, SIZE, keyOf);
		expect(next.items[0]).toEqual({ id: "a", likes: 4 });
		expect(next.items).toHaveLength(6);
	});

	test("with only the first page loaded it takes its place", () => {
		const first = { items: rows("a", "b", "c"), more: true, page: 1 };
		const next = withFreshTop(first, rows("new", "a", "b"), SIZE, keyOf);
		expect(idsOf(next)).toEqual(["new", "a", "b"]);
		expect(next.page).toBe(1);
	});

	test("it starts over when it does not reach the old rows", () => {
		const next = withFreshTop(TWO_PAGES, rows("x", "y", "z"), SIZE, keyOf);
		expect(idsOf(next)).toEqual(["x", "y", "z"]);
		expect(next.page).toBe(1);
	});
});

describe("a first page that failed", () => {
	const failed = firstPage<Row>(null, SIZE);
	const first = firstPage(rows("a", "b", "c"), SIZE);

	test("is not an empty feed", () => {
		expect(neverLoaded(failed)).toBe(true);
		expect(neverLoaded(firstPage([], SIZE))).toBe(false);
		expect(firstPage([], SIZE).more).toBe(false);
	});

	test("is asked for again, and nothing else before it is there", () => {
		expect(nextPages(failed, failed)).toEqual({ news: 1, posts: 1 });
		expect(nextPages(failed, first)).toEqual({ news: null, posts: 1 });
		expect(nextPages(first, failed)).toEqual({ news: 1, posts: null });
	});

	test("then both go on together, up to the end of each", () => {
		expect(nextPages(first, TWO_PAGES)).toEqual({ news: 3, posts: 2 });
		const ended = { ...first, more: false };
		expect(nextPages(ended, first)).toEqual({ news: 2, posts: null });
	});

	test("stays unloaded when the feed starts again without it", () => {
		const news = firstPage<NewsStory>(null, SIZE);
		expect(newsFromTop(news, null)).toBe(news);
	});
});

describe("the server sent the page again", () => {
	const same = { keyOf, same: true, size: SIZE };
	const other = { ...same, same: false };

	test("the rows stay when it could not read them", () => {
		expect(withServerPage(TWO_PAGES, null, same)).toBe(TWO_PAGES);
	});

	test("another feed that failed has no rows and can be tried again", () => {
		const next = withServerPage(TWO_PAGES, null, other);
		expect(next.items).toEqual([]);
		expect(neverLoaded(next)).toBe(true);
	});

	test("the same feed gets it on top, another feed starts from it", () => {
		const fresh = rows("new", "a", "b");
		expect(withServerPage(TWO_PAGES, fresh, same).items).toHaveLength(7);
		expect(withServerPage(TWO_PAGES, fresh, other).items).toEqual(fresh);
	});

	test("it fills a feed that had failed", () => {
		const failed = firstPage<Row>(null, SIZE);
		const next = withServerPage(failed, rows("a", "b"), same);
		expect(idsOf(next)).toEqual(["a", "b"]);
		expect(next.page).toBe(1);
	});
});
