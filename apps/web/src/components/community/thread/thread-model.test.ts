import { describe, expect, test } from "bun:test";
import type { CommunityPost, ThreadRepliesPage } from "@updatenight/types";
import {
	firstPageWithoutSent,
	isDoubleTap,
	loadNextPage,
	loginHref,
	moreRepliesLabel,
	nextPageNumber,
	postExcerpt,
	postPath,
	REPLY_EVENT,
	repliesLeft,
	replyRequestOf,
	replyViewHref,
	replyViewOfSearch,
	signUpHref,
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
		expect(signUpHref("/news?page=2")).toBe(
			"/signup?redirect=%2Fnews%3Fpage%3D2"
		);
	});

	test("a page address with its own query comes back whole", () => {
		const page = "/confirm-email?token=a.b-c%2Bd%3D&from=mail";
		for (const href of [loginHref(page), signUpHref(page)]) {
			const { searchParams } = new URL(href, "https://updatenight.com");
			expect([...searchParams.keys()]).toEqual(["redirect"]);
			expect(searchParams.get("redirect")).toBe(page);
		}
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

	test("one sent before the page was read counts once", () => {
		const direct = [post("n1"), post("n2")];
		const first = (readAt?: string) =>
			firstPageWithoutSent(
				{ ...page(["a", "b"], 5), readAt },
				{ direct, gone: new Map([["n2", "deleted"]]), sent: direct }
			);
		// The five are a, b, n1 and two more.
		const after = withSentReplies(first("2026-12-11T00:00:01.000Z"), direct);
		expect(after.total).toBe(6);
		expect(repliesLeft(first("2026-12-11T00:00:01.000Z"))).toBe(2);
		// Read before they were sent, or by an older server: all five are others.
		expect(repliesLeft(first("2026-12-10T00:00:00.000Z"))).toBe(3);
		expect(repliesLeft(first())).toBe(3);
	});

	test("a page full of what is shown already leads to the one after it", async () => {
		// Two replies came in since: page 2 of Newest is what page 1 was.
		const pages: Record<number, ThreadRepliesPage> = {
			2: { ...page(["a", "b"], 5), page: 2 },
			3: { ...page(["c"], 5), page: 3 },
		};
		const asked: number[] = [];
		const merged = await loadNextPage({
			base: page(["a", "b"], 3),
			dropped: 0,
			load: (at) => {
				asked.push(at);
				return Promise.resolve(pages[at] as ThreadRepliesPage);
			},
			sent: [],
		});
		expect(asked).toEqual([2, 3]);
		expect(merged.items.map((item) => item.post.id)).toEqual(["a", "b", "c"]);
		expect(repliesLeft(merged)).toBe(0);
	});

	test("one deleted here no longer takes a place on the server", () => {
		const shown = page(["a", "b"], 5);
		expect(nextPageNumber(shown, 1)).toBe(1);
		const merged = withNextPage(shown, page(["b", "c"], 4), { dropped: 1 });
		expect(merged.items.map((item) => item.post.id)).toEqual(["a", "b", "c"]);
		expect(repliesLeft(merged)).toBe(2);
	});

	test("one sent here is on the screen, so it is not left to load", () => {
		const merged = withNextPage(
			page(["a", "b"], 5),
			{ ...page(["b", "c"], 6), page: 2 },
			{ sent: [post("n")] }
		);
		expect(repliesLeft(merged)).toBe(2);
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

	test("shows typed marks without the backslash they are saved with", () => {
		expect(postExcerpt("5 \\* 3 \\> 14 and \\_\\_init\\_\\_")).toBe(
			"5 * 3 > 14 and __init__"
		);
		expect(postExcerpt("1\\. **One** \\[draft\\]")).toBe("1. One [draft]");
	});

	test("never cuts an emoji in half", () => {
		expect(postExcerpt("🚀".repeat(10), 12)).toBe(`${"🚀".repeat(4)}...`);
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

describe("the view of the replies", () => {
	test("reads the order and the filter from the address", () => {
		expect(replyViewOfSearch("?sort=newest&show=author")).toEqual({
			show: "author",
			sort: "newest",
		});
		const usual = { show: "all", sort: "top" } as const;
		expect(replyViewOfSearch("?sort=loud&show=friends")).toEqual(usual);
		expect(replyViewOfSearch("")).toEqual(usual);
	});

	test("keeps the hash of the page and the rest of its query", () => {
		expect(
			replyViewHref("/news/1#replies", { show: "all", sort: "newest" })
		).toBe("/news/1?sort=newest#replies");
		expect(
			replyViewHref("/posts/1?from=mail&show=author", {
				show: "following",
				sort: "newest",
			})
		).toBe("/posts/1?from=mail&sort=newest&show=following");
		expect(
			replyViewHref("/posts/1?sort=newest", { show: "all", sort: "top" })
		).toBe("/posts/1");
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
