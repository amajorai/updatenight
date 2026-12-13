import { describe, expect, test } from "bun:test";
import {
	mergeNew,
	NEW_POSTS_MAX_WAIT_MS,
	NEW_POSTS_POLL_MS,
	newestTime,
	newPostsLabel,
	newPostsSince,
	nextCheckIn,
	PULL_MAX,
	PULL_THRESHOLD,
	pullDistance,
	pullIntent,
	pullReady,
} from "./feed-live";

const at = (minute: number) => Date.UTC(2026, 11, 11, 12, minute);

const post = (id: string, minute: number) => ({
	createdAt: new Date(at(minute)).toISOString(),
	id,
});

const ids = (posts: { id: string }[]) => posts.map((item) => item.id);

describe("mergeNew", () => {
	test("puts the new posts on top, newest first", () => {
		const list = [post("b", 10), post("a", 5)];
		const fresh = [post("c", 15), post("d", 20)];
		expect(ids(mergeNew(list, fresh))).toEqual(["d", "c", "b", "a"]);
	});

	test("never shows a post twice, and a shown post keeps its place", () => {
		const list = [post("b", 10), post("a", 5)];
		const fresh = [post("d", 20), post("b", 10), post("d", 20)];
		expect(ids(mergeNew(list, fresh))).toEqual(["d", "b", "a"]);
	});

	test("keeps the list as it is when nothing is new", () => {
		const list = [post("b", 10), post("a", 5)];
		expect(ids(mergeNew(list, []))).toEqual(["b", "a"]);
		expect(ids(mergeNew(list, list))).toEqual(["b", "a"]);
	});

	test("fills an empty feed", () => {
		expect(ids(mergeNew([], [post("a", 1)]))).toEqual(["a"]);
	});
});

describe("newestTime", () => {
	test("is the time of the newest post", () => {
		expect(newestTime([post("a", 5), post("b", 10)])).toBe(at(10));
		expect(newestTime([])).toBe(Number.NEGATIVE_INFINITY);
	});
});

describe("newPostsSince", () => {
	const shown = [post("b", 10), post("a", 5)];

	test("counts from the newest post shown", () => {
		expect(newPostsSince(shown, null)).toBe(new Date(at(10)).toISOString());
		expect(newPostsSince(shown, at(2))).toBe(new Date(at(10)).toISOString());
	});

	test("counts from when the tab opened when that is later", () => {
		expect(newPostsSince(shown, at(30))).toBe(new Date(at(30)).toISOString());
		expect(newPostsSince([], at(30))).toBe(new Date(at(30)).toISOString());
	});

	test("has nothing to count from with no posts and no start", () => {
		expect(newPostsSince([], null)).toBeNull();
	});
});

describe("nextCheckIn", () => {
	test("waits longer after each failed check, up to the most", () => {
		expect(nextCheckIn(0)).toBe(NEW_POSTS_POLL_MS);
		expect(nextCheckIn(1)).toBe(NEW_POSTS_POLL_MS * 2);
		expect(nextCheckIn(20)).toBe(NEW_POSTS_MAX_WAIT_MS);
	});
});

describe("newPostsLabel", () => {
	test("counts one post, many, and stops at 99+", () => {
		expect(newPostsLabel(1)).toBe("1 new post");
		expect(newPostsLabel(4)).toBe("4 new posts");
		expect(newPostsLabel(99)).toBe("99 new posts");
		expect(newPostsLabel(100)).toBe("99+ new posts");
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
