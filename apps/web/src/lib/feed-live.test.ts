import { describe, expect, test } from "bun:test";
import {
	heldPosts,
	mergeHeld,
	newestTime,
	newPostsLabel,
	PULL_MAX,
	PULL_THRESHOLD,
	pillAuthors,
	pullDistance,
	pullIntent,
	pullReady,
	waitingPosts,
} from "./feed-live";

const post = (id: string, minute: number, handle = id) => ({
	author: { handle },
	createdAt: new Date(Date.UTC(2026, 11, 11, 12, minute)).toISOString(),
	id,
});

const ids = (posts: { id: string }[]) => posts.map((item) => item.id);

describe("heldPosts", () => {
	const shown = [post("b", 10), post("a", 5)];

	test("holds the posts newer than the newest one shown", () => {
		const page = [post("d", 20), post("c", 15), post("b", 10), post("a", 5)];
		expect(ids(heldPosts(shown, [], page))).toEqual(["d", "c"]);
	});

	test("never holds a post the feed already shows", () => {
		expect(heldPosts(shown, [], shown)).toEqual([]);
	});

	test("leaves older unseen posts to the pages below", () => {
		expect(heldPosts(shown, [], [post("old", 1)])).toEqual([]);
	});

	test("keeps posts held before, after the new ones, once each", () => {
		const held = [post("c", 15)];
		const page = [post("e", 25), post("d", 20), post("c", 15)];
		expect(ids(heldPosts(shown, held, page))).toEqual(["e", "d", "c"]);
		expect(ids(heldPosts(shown, [post("x", 30)], [post("d", 20)]))).toEqual([
			"d",
			"x",
		]);
	});

	test("holds every post of the page when the feed is empty", () => {
		expect(ids(heldPosts([], [], [post("a", 1)]))).toEqual(["a"]);
	});
});

describe("waitingPosts", () => {
	test("drops held posts the feed has since shown", () => {
		const held = [post("c", 15), post("b", 10)];
		expect(ids(waitingPosts([post("b", 10)], held))).toEqual(["c"]);
	});
});

describe("mergeHeld", () => {
	test("puts the held posts on top without repeating any", () => {
		const list = [post("b", 10), post("a", 5)];
		const held = [post("d", 20), post("b", 10)];
		expect(ids(mergeHeld(list, held))).toEqual(["d", "b", "a"]);
	});
});

describe("newestTime", () => {
	test("is the time of the newest post", () => {
		expect(newestTime([post("a", 5), post("b", 10)])).toBe(
			Date.UTC(2026, 11, 11, 12, 10)
		);
		expect(newestTime([])).toBe(Number.NEGATIVE_INFINITY);
	});
});

describe("pillAuthors", () => {
	test("shows up to three people, each once", () => {
		const held = [
			post("1", 1, "ana"),
			post("2", 2, "ana"),
			post("3", 3, "bo"),
			post("4", 4, "cy"),
			post("5", 5, "di"),
		];
		expect(pillAuthors(held).map((author) => author.handle)).toEqual([
			"ana",
			"bo",
			"cy",
		]);
	});
});

describe("newPostsLabel", () => {
	test("counts one post and many", () => {
		expect(newPostsLabel(1)).toBe("1 new post");
		expect(newPostsLabel(4)).toBe("4 new posts");
	});
});

describe("pull to refresh", () => {
	test("the spinner moves half as far as the finger, up to the most", () => {
		expect(pullDistance(-20)).toBe(0);
		expect(pullDistance(0)).toBe(0);
		expect(pullDistance(40)).toBe(20);
		expect(pullDistance(1000)).toBe(PULL_MAX);
	});

	test("tells a pull down from a scroll up or a sideways swipe", () => {
		expect(pullIntent(2, 3)).toBe("wait");
		expect(pullIntent(2, 20)).toBe("pull");
		expect(pullIntent(0, -20)).toBe("other");
		expect(pullIntent(30, 10)).toBe("other");
	});

	test("refreshes only past the threshold", () => {
		expect(pullReady(pullDistance(PULL_THRESHOLD * 2 - 2))).toBe(false);
		expect(pullReady(pullDistance(PULL_THRESHOLD * 2))).toBe(true);
	});
});
