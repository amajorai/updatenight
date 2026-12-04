import { describe, expect, test } from "bun:test";
import {
	appendNew,
	FEED_NEWS_PAGE,
	FEED_POSTS_PAGE,
	mixFeed,
	POSTS_PER_STORY,
} from "./feed-mix";

const kinds = (items: { kind: string }[]) => items.map((item) => item.kind);
const ids = <T>(
	items: ({ kind: "post"; post: T } | { kind: "news"; story: T })[]
) => items.map((item) => (item.kind === "post" ? item.post : item.story));

describe("mixFeed", () => {
	test("puts a story after every two posts", () => {
		expect(kinds(mixFeed([1, 2, 3, 4, 5], ["a", "b", "c"]))).toEqual([
			"post",
			"post",
			"news",
			"post",
			"post",
			"news",
			"post",
			"news",
		]);
	});

	test("keeps the order of posts and stories", () => {
		expect(ids(mixFeed(["p1", "p2", "p3", "p4"], ["s1", "s2"]))).toEqual([
			"p1",
			"p2",
			"s1",
			"p3",
			"p4",
			"s2",
		]);
	});

	test("shows the stories alone when nobody has posted", () => {
		expect(kinds(mixFeed([], ["a", "b"]))).toEqual(["news", "news"]);
	});

	test("gives every story left after the posts a row, never a folded list", () => {
		const items = mixFeed(["p1"], ["s1", "s2", "s3", "s4", "s5", "s6"]);
		expect(ids(items)).toEqual(["p1", "s1", "s2", "s3", "s4", "s5", "s6"]);
	});

	test("shows the posts alone when there is no news", () => {
		expect(kinds(mixFeed([1, 2, 3], []))).toEqual(["post", "post", "post"]);
	});

	test("a second page of both lands after the first without moving it", () => {
		const page = (prefix: string, size: number, from: number) =>
			Array.from({ length: size }, (_, i) => `${prefix}${from + i}`);
		const first = mixFeed(
			page("p", FEED_POSTS_PAGE, 0),
			page("s", FEED_NEWS_PAGE, 0)
		);
		const both = mixFeed(
			page("p", FEED_POSTS_PAGE * 2, 0),
			page("s", FEED_NEWS_PAGE * 2, 0)
		);
		expect(both.slice(0, first.length)).toEqual(first);
		expect(FEED_NEWS_PAGE * POSTS_PER_STORY).toBe(FEED_POSTS_PAGE);
	});
});

describe("appendNew", () => {
	test("adds only what the list does not have yet", () => {
		expect(appendNew(["a", "b"], ["b", "c", "d"], (x) => x)).toEqual([
			"a",
			"b",
			"c",
			"d",
		]);
	});
});
