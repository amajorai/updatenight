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
	withNextPage,
	withSentAnswer,
	withSentReply,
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
		expect(moreRepliesLabel(1)).toBe("Show 1 more reply");
		expect(moreRepliesLabel(4)).toBe("Show 4 more replies");
	});
});

describe("a page of replies", () => {
	test("a sent reply goes last, once", () => {
		const sent = withSentReply(page(["a"], 1), post("b"));
		expect(sent.items.map((item) => item.post.id)).toEqual(["a", "b"]);
		expect(sent.total).toBe(2);
		expect(withSentReply(sent, post("b"))).toBe(sent);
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

describe("an answer to a reply", () => {
	test("shows among the reply's first answers, once", () => {
		const answer = { ...post("c"), replyToId: "a" };
		const sent = withSentAnswer(page(["a", "b"], 2), answer);
		expect(sent.items[0]?.preview.map((item) => item.id)).toEqual(["c"]);
		expect(sent.items[0]?.post.replyCount).toBe(1);
		expect(withSentAnswer(sent, answer)).toBe(sent);
	});

	test("an answer to an answer counts on that answer", () => {
		const first = withSentAnswer(page(["a"], 1), {
			...post("c"),
			replyToId: "a",
		});
		const deeper = withSentAnswer(first, { ...post("d"), replyToId: "c" });
		expect(deeper.items[0]?.preview[0]?.replyCount).toBe(1);
		expect(deeper.items[0]?.preview).toHaveLength(1);
	});

	test("an answer to a reply not in the list changes nothing", () => {
		const start = page(["a"], 1);
		expect(withSentAnswer(start, { ...post("z"), replyToId: "q" })).toBe(start);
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
