import { describe, expect, test } from "bun:test";
import type { CommunityPost, ThreadRepliesPage } from "@updatenight/types";
import {
	isDoubleTap,
	loginHref,
	moreRepliesLabel,
	nextPageNumber,
	postExcerpt,
	postPath,
	REPLY_EVENT,
	repliesLeft,
	replyRequestOf,
	sortedHref,
	sortOfSearch,
	withNextPage,
	withSentReplies,
} from "./thread-model";

function post(id: string): CommunityPost {
	return {
		author: { handle: `h-${id}`, name: id },
		body: id,
		createdAt: "2026-12-11T00:00:00.000Z",
		id,
		likeCount: 0,
		liked: false,
		replyCount: 0,
		replyToId: "root",
		rootId: "root",
		tags: [],
		target: null,
		type: "reply",
	};
}

function page(ids: string[], total: number, limit = 2): ThreadRepliesPage {
	return {
		items: ids.map((id) => ({ moreReplies: 0, post: post(id), preview: [] })),
		limit,
		page: 1,
		total,
	};
}

describe("paths", () => {
	test("a post and a reply each have a page", () => {
		expect(postPath("abc")).toBe("/posts/abc");
	});

	test("signing in comes back to the page", () => {
		expect(loginHref("/posts/abc")).toBe("/login?redirect=%2Fposts%2Fabc");
	});
});

describe("moreRepliesLabel", () => {
	test("counts in words", () => {
		expect(moreRepliesLabel(1)).toBe("View 1 more reply");
		expect(moreRepliesLabel(4)).toBe("View 4 more replies");
	});
});

describe("a page of replies", () => {
	test("a sent reply goes first, newest first, once", () => {
		const sent = withSentReplies(page(["a"], 1), [post("b"), post("c")]);
		expect(sent.items.map((item) => item.post.id)).toEqual(["c", "b", "a"]);
		expect(sent.total).toBe(3);
		const start = page(["a", "b"], 2);
		expect(withSentReplies(start, [post("b")])).toBe(start);
	});

	test("the next page adds what is not shown yet", () => {
		const first = page(["a", "b"], 3);
		expect(repliesLeft(first)).toBe(1);
		expect(nextPageNumber(first)).toBe(2);
		const both = withNextPage(first, { ...page(["b", "c"], 3), page: 2 });
		expect(both.items.map((item) => item.post.id)).toEqual(["a", "b", "c"]);
		expect(repliesLeft(both)).toBe(0);
	});
});

describe("postExcerpt", () => {
	test("reads the words without Markdown, cut at a word", () => {
		expect(postExcerpt("**Shipped** the [docs](https://x.dev) today")).toBe(
			"Shipped the docs today"
		);
		expect(postExcerpt("one two three four five", 12)).toBe("one two...");
	});

	test("keeps tags and names that hold a Markdown mark", () => {
		expect(postExcerpt("#agents in C# with snake_case")).toBe(
			"#agents in C# with snake_case"
		);
		expect(postExcerpt("## Notes\n\n_One_ **_two_** #mcp")).toBe(
			"Notes One two #mcp"
		);
	});
});

describe("isDoubleTap", () => {
	test("two taps close in time and place are a double tap", () => {
		const first = { time: 1000, x: 100, y: 100 };
		expect(isDoubleTap(null, first)).toBe(false);
		expect(isDoubleTap(first, { time: 1250, x: 110, y: 105 })).toBe(true);
		expect(isDoubleTap(first, { time: 1400, x: 100, y: 100 })).toBe(false);
		expect(isDoubleTap(first, { time: 1200, x: 160, y: 100 })).toBe(false);
	});
});

describe("the sort", () => {
	test("reads Newest from the address, Top otherwise", () => {
		expect(sortOfSearch("?sort=newest")).toBe("newest");
		expect(sortOfSearch("?sort=loud")).toBe("top");
		expect(sortOfSearch("")).toBe("top");
	});

	test("keeps the hash of the page", () => {
		expect(sortedHref("/news/1#replies", "newest")).toBe(
			"/news/1?sort=newest#replies"
		);
		expect(sortedHref("/posts/1", "top")).toBe("/posts/1");
	});
});

describe("reply requests", () => {
	test("reads the post a reply button asks to answer", () => {
		const event = new CustomEvent(REPLY_EVENT, {
			detail: { handle: "ada", id: "p1" },
		});
		expect(replyRequestOf(event)).toEqual({ handle: "ada", id: "p1" });
	});

	test("a bare event asks for no post", () => {
		expect(replyRequestOf(new Event(REPLY_EVENT))).toBeNull();
		expect(
			replyRequestOf(new CustomEvent(REPLY_EVENT, { detail: { id: 1 } }))
		).toBeNull();
	});
});
