import { describe, expect, test } from "bun:test";
import { type ForYouItem, shownIn } from "./for-you-data";

const ROWS = [
	{ entry: { _id: "e1" }, kind: "entry", reason: "" },
	{ kind: "news", reason: "", story: { _id: "n1" } },
	{ kind: "post", post: { id: "p1" } },
	{ kind: "post", post: { id: "p2" } },
] as unknown as ForYouItem[];

describe("what For you shows over the feed", () => {
	test("names its posts and stories, so the feed leaves both out", () => {
		const { posts, stories } = shownIn(ROWS);
		expect([...posts]).toEqual(["p1", "p2"]);
		expect([...stories]).toEqual(["n1"]);
	});

	test("is nothing before its rows are there", () => {
		const { posts, stories } = shownIn([]);
		expect(posts.size + stories.size).toBe(0);
	});
});
