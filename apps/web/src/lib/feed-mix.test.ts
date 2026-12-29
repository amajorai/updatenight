import { describe, expect, test } from "bun:test";
import {
	appendNew,
	FEED_NEWS_PAGE,
	FEED_POSTS_PAGE,
	ISSUE_BY_ROW,
	mixFeed,
	POSTS_PER_STORY,
	withIssues,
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

describe("withIssues", () => {
	/** News rows posted at these times, newest first. */
	const stories = (...days: number[]) =>
		mixFeed(
			[] as { createdAt: string }[],
			days.map((day) => ({ postedAt: new Date(day).toISOString() }))
		);
	const DAY = 86_400_000;
	const issue = (day: number) => ({ sentAt: new Date(day).toISOString() });
	/** The rows as "news" and "issue", in their order. */
	const order = (
		rows: ReturnType<typeof stories>,
		issues: { sentAt: string | null }[],
		done = false
	) => kinds(withIssues(rows, issues, done));

	test("puts an issue before the first row older than it", () => {
		expect(order(stories(9 * DAY, 8 * DAY, 6 * DAY), [issue(7 * DAY)])).toEqual(
			["news", "news", "issue", "news"]
		);
	});

	test("reads the time of a post as well", () => {
		const rows = mixFeed(
			[{ createdAt: new Date(5 * DAY).toISOString() }],
			[{ postedAt: new Date(4 * DAY).toISOString() }]
		);
		expect(kinds(withIssues(rows, [issue(6 * DAY)], false))).toEqual([
			"issue",
			"post",
			"news",
		]);
	});

	test("shows the newest issue near the top when the rows are all newer", () => {
		const rows = stories(...Array.from({ length: 10 }, () => 9 * DAY));
		const shown = order(rows, [issue(3 * DAY), issue(2 * DAY)]);
		expect(shown.indexOf("issue")).toBe(ISSUE_BY_ROW);
		expect(shown.filter((kind) => kind === "issue")).toHaveLength(1);
	});

	test("a next page never moves a row already on screen", () => {
		const first = stories(...Array.from({ length: 10 }, () => 9 * DAY));
		const both = stories(
			...Array.from({ length: 10 }, () => 9 * DAY),
			4 * DAY,
			DAY
		);
		const issues = [issue(5 * DAY), issue(2 * DAY)];
		const before = withIssues(first, issues, false);
		const after = withIssues(both, issues, true);
		expect(after.slice(0, before.length)).toEqual(before);
		expect(after.filter((item) => item.kind === "issue")).toHaveLength(2);
	});

	test("puts what is left at the end once everything is loaded", () => {
		const rows = stories(9 * DAY);
		expect(order(rows, [issue(DAY)])).toEqual(["news"]);
		expect(order(rows, [issue(DAY)], true)).toEqual(["news", "issue"]);
	});

	test("changes nothing without issues", () => {
		const rows = stories(9 * DAY, 8 * DAY);
		expect(withIssues(rows, [], true)).toEqual(rows);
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
