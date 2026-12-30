import { describe, expect, it } from "bun:test";
import {
	accountInsightsOf,
	changeOf,
	type InsightInput,
	insightDates,
	zoneOr,
} from "./account-insights.ts";
import { ownPostsFilter } from "./account-insights-posts.ts";

const NOW = Date.parse("2026-12-30T12:00:00+08:00");
const SOURCES = {
	feed: 4,
	links: 0,
	newsletter: 1,
	other: 0,
	profile: 0,
	search: 2,
};

function input(overrides: Partial<InsightInput> = {}): InsightInput {
	const { before, dates } = insightDates("7", null, NOW);
	return {
		before,
		countedSince: "2026-12-01",
		dates,
		followersNow: 12,
		follows: [
			{ day: "2026-12-20", follows: 1, unfollows: 0 },
			{ day: "2026-12-29", follows: 3, unfollows: 1 },
		],
		followsSince: "2026-11-01",
		handle: "ada",
		hours: Array.from({ length: 24 }, () => 1),
		live: [
			{
				day: "2026-12-30",
				postViews: 10,
				profileViews: 2,
				shares: 1,
				userId: "ada",
				viewers: 6,
			},
		],
		name: "Ada",
		range: "7",
		replies: [
			{ count: 2, day: "2026-12-30" },
			{ count: 1, day: "2026-12-19" },
		],
		rolledThrough: "2026-12-29",
		stored: [
			{ day: "2026-12-19", likes: 1, postViews: 5, profileViews: 3 },
			{
				day: "2026-12-29",
				likes: 2,
				linkClicks: 1,
				postViews: 4,
				sources: SOURCES,
			},
			// Today's likes are here already, its views are still live.
			{ day: "2026-12-30", likes: 1, postViews: 0 },
		],
		timeZone: "Asia/Singapore",
		viewers: { before: 4, followers: 2, now: 8 },
		viewersFrom: "2026-12-24",
		viewsSince: "2026-10-01",
		websiteUrl: "https://example.com",
		...overrides,
	};
}

describe("the days of a range", () => {
	it("has as many days before the range as in it", () => {
		const { before, dates } = insightDates("30", null, NOW);
		expect(dates).toHaveLength(30);
		expect(before).toHaveLength(30);
		expect(dates.at(-1)).toBe("2026-12-30");
		expect(before.at(-1)).toBe("2026-11-30");
	});

	it("starts all time at the first counted day, else today", () => {
		expect(insightDates("all", "2026-12-28", NOW)).toEqual({
			before: [],
			dates: ["2026-12-28", "2026-12-29", "2026-12-30"],
		});
		expect(insightDates("all", null, NOW).dates).toEqual(["2026-12-30"]);
	});
});

describe("the numbers of the page", () => {
	it("adds up the written days and the live ones", () => {
		const { days, totals } = accountInsightsOf(input());
		expect(days).toHaveLength(7);
		expect(totals).toEqual({
			followers: 12,
			follows: 3,
			interactions: 6,
			likes: 3,
			linkClicks: 1,
			netFollowers: 2,
			postViews: 14,
			profileViews: 2,
			replies: 2,
			shares: 1,
			unfollows: 1,
			viewers: 8,
			views: 16,
		});
		expect(days.at(-1)).toMatchObject({ followers: 12, viewers: 6 });
		expect(days.at(-3)).toMatchObject({ followers: 10 });
	});

	it("compares with the days before when all of them were counted", () => {
		const { changes } = accountInsightsOf(input());
		expect(changes.views).toEqual({
			before: 8,
			now: 16,
			percent: 100,
			postsOnly: false,
		});
		expect(changes.interactions).toEqual({ before: 2, now: 6, percent: 200 });
		expect(changes.viewers).toEqual({ before: 4, now: 8, percent: 100 });
		expect(changes.followers).toEqual({ before: 1, now: 2, percent: 100 });
	});

	it("compares post views alone while the rest began later", () => {
		const { changes } = accountInsightsOf(
			input({ countedSince: "2026-12-17" })
		);
		expect(changes.views).toMatchObject({
			before: 5,
			now: 14,
			postsOnly: true,
		});
		expect(changes.interactions).toBeNull();
		expect(changes.viewers).toBeNull();
	});

	it("compares nothing with days that were not counted", () => {
		const { changes } = accountInsightsOf(
			input({
				countedSince: "2026-12-29",
				followsSince: "2026-12-17",
				viewsSince: "2026-12-17",
			})
		);
		expect(changes).toEqual({
			followers: null,
			interactions: null,
			viewers: null,
			views: null,
		});
	});

	it("says nothing about a handful of viewers", () => {
		const few = accountInsightsOf(
			input({ viewers: { before: 0, followers: 1, now: 4 } })
		);
		expect(few.audience).toBeNull();
		expect(few.hours).toBeNull();
		expect(few.sources).toBeNull();
		const enough = accountInsightsOf(input());
		expect(enough.audience).toEqual({ followers: 2, others: 6 });
		expect(enough.sources).toEqual(SOURCES);
	});

	it("has zeros, not guesses, for an account without anything", () => {
		const empty = accountInsightsOf(
			input({
				followersNow: 0,
				follows: [],
				live: [],
				replies: [],
				stored: [],
				viewers: { before: 0, followers: 0, now: 0 },
			})
		);
		expect(Object.values(empty.totals).every((count) => count === 0)).toBe(
			true
		);
		expect(empty.changes.views).toMatchObject({ before: 0, percent: null });
	});
});

it("has no percent from zero, and rounds the rest", () => {
	expect(changeOf(5, 0).percent).toBeNull();
	expect(changeOf(0, 0).percent).toBeNull();
	expect(changeOf(1, 3).percent).toBe(-67);
	expect(changeOf(3, 3).percent).toBe(0);
});

it("takes only real time zones", () => {
	expect(zoneOr("Europe/Berlin", "UTC")).toBe("Europe/Berlin");
	for (const bad of [undefined, "", "Mars/Base", "$where", "+08:00"]) {
		expect(zoneOr(bad, "UTC")).toBe("UTC");
	}
});

it("lists own open posts and takes a search as plain words", () => {
	expect(ownPostsFilter("ada", { q: "a.b", type: "posts" })).toEqual({
		authorId: "ada",
		body: { $options: "i", $regex: "a\\.b" },
		deletedAt: null,
		status: "published",
		type: { $ne: "reply" },
	});
	expect(ownPostsFilter("ada", { q: "", type: "replies" })).toEqual({
		authorId: "ada",
		deletedAt: null,
		status: "published",
		type: "reply",
	});
});
