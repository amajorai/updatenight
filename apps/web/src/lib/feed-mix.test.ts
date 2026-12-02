import { describe, expect, test } from "bun:test";
import { mixFeed } from "./feed-mix";

const kinds = (items: { kind: string }[]) => items.map((item) => item.kind);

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
		const items = mixFeed(["p1", "p2", "p3", "p4"], ["s1", "s2"]);
		expect(
			items.map((item) => (item.kind === "post" ? item.post : item.story))
		).toEqual(["p1", "p2", "s1", "p3", "p4", "s2"]);
	});

	test("shows the stories alone when nobody has posted", () => {
		expect(kinds(mixFeed([], ["a", "b"]))).toEqual(["news", "news"]);
	});

	test("folds the stories after the third into one digest", () => {
		const items = mixFeed(["p1"], ["s1", "s2", "s3", "s4", "s5", "s6"]);
		expect(kinds(items)).toEqual(["post", "news", "news", "news", "digest"]);
		const last = items.at(-1);
		expect(last?.kind === "digest" ? last.stories : []).toEqual([
			"s4",
			"s5",
			"s6",
		]);
	});

	test("keeps a single story a row, not a digest of one", () => {
		expect(kinds(mixFeed([], ["a", "b", "c", "d"]))).toEqual([
			"news",
			"news",
			"news",
			"news",
		]);
	});

	test("shows the posts alone when there is no news", () => {
		expect(kinds(mixFeed([1, 2, 3], []))).toEqual(["post", "post", "post"]);
	});
});
