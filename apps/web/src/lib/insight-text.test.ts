import { describe, expect, it } from "bun:test";
import type {
	AccountInsights,
	InsightDay,
} from "@updatenight/types/account-insights";
import {
	changeText,
	insightSummary,
	insightsCsv,
	insightsFileName,
	signed,
} from "./insight-text";

const day = (date: string, fields: Partial<InsightDay> = {}): InsightDay => ({
	date,
	followers: 0,
	follows: 0,
	likes: 0,
	linkClicks: 0,
	postViews: 0,
	profileViews: 0,
	replies: 0,
	shares: 0,
	unfollows: 0,
	viewers: 0,
	...fields,
});

const NONE = {
	followers: null,
	interactions: null,
	viewers: null,
	views: null,
};

function insights(overrides: Partial<AccountInsights> = {}): AccountInsights {
	return {
		audience: null,
		changes: NONE,
		countedSince: "2026-12-30",
		countries: { followers: null, viewers: null },
		days: [
			day("2026-12-29", { followers: 4, postViews: 7, viewers: 5 }),
			day("2026-12-30", { followers: 5, follows: 1, likes: 2, postViews: 3 }),
		],
		followsSince: "2026-12-30",
		handle: "ada",
		hours: null,
		name: "Ada",
		range: "7",
		sources: null,
		timeZone: "UTC",
		totals: {
			followers: 5,
			follows: 1,
			interactions: 2,
			likes: 2,
			linkClicks: 0,
			netFollowers: 1,
			postViews: 10,
			profileViews: 0,
			replies: 0,
			shares: 0,
			unfollows: 0,
			viewers: 6,
			views: 10,
		},
		viewersFrom: "2026-12-24",
		websiteUrl: null,
		...overrides,
	};
}

const compared = (
	now: number,
	before: number,
	percent: number | null,
	postsOnly = false
) =>
	insights({
		changes: { ...NONE, views: { before, now, percent, postsOnly } },
	});

describe("the summary", () => {
	it("says how much more or fewer views there were", () => {
		expect(insightSummary(compared(12, 10, 20))).toBe(
			"Your posts and profile got 12 views in the last 7 days, 20% more than in the 7 days before."
		);
		expect(insightSummary(compared(1, 4, -75))).toBe(
			"Your posts and profile got 1 view in the last 7 days, 75% fewer than in the 7 days before."
		);
	});

	it("says when nothing changed", () => {
		expect(insightSummary(compared(10, 10, 0))).toContain(
			", the same as in the 7 days before."
		);
		expect(insightSummary(compared(1001, 1000, 0))).toContain(
			", about the same as in the 7 days before."
		);
	});

	it("has no percent after zero views", () => {
		expect(insightSummary(compared(3, 0, null))).toBe(
			"Your posts and profile got 3 views in the last 7 days, after none in the 7 days before."
		);
		expect(insightSummary(compared(0, 5, -100))).toBe(
			"Your posts and profile got no views in the last 7 days, after 5 in the 7 days before."
		);
	});

	it("compares nothing when there is nothing to compare with", () => {
		expect(insightSummary(insights())).toBe(
			"Your posts and profile got 10 views in the last 7 days."
		);
		expect(insightSummary(insights({ range: "all" }))).toBe(
			"Your posts and profile got 10 views so far."
		);
		expect(insightSummary(compared(0, 0, null))).toBe(
			"Your posts and profile got no views in the last 7 days."
		);
	});

	it("speaks of posts alone while profile views are new", () => {
		expect(insightSummary(compared(9, 6, 50, true))).toBe(
			"Your posts got 9 views in the last 7 days, 50% more than in the 7 days before."
		);
	});

	it("names the top audience", () => {
		const of = (followers: number, others: number, own = true) =>
			insightSummary(insights({ audience: { followers, others } }), own);
		expect(of(4, 2)).toEndWith(" Most viewers follow you.");
		expect(of(2, 4)).toEndWith(" Most viewers do not follow you yet.");
		expect(of(3, 3)).toEndWith(" Half of the viewers follow you.");
		expect(of(4, 2, false)).toBe(
			"Ada's posts and profile got 10 views in the last 7 days. Most viewers follow them."
		);
	});
});

it("writes a change as a percent, or as the number before", () => {
	expect(changeText({ before: 2, now: 3, percent: 50 }, "30")).toBe(
		"+50% vs the 30 days before"
	);
	expect(changeText({ before: 4, now: 2, percent: -50 }, "30")).toBe(
		"-50% vs the 30 days before"
	);
	expect(changeText({ before: 0, now: 2, percent: null }, "7")).toBe(
		"0 in the 7 days before"
	);
	expect(changeText({ before: 0, now: 0, percent: null }, "7")).toBe(
		"Same as the 7 days before"
	);
	expect(changeText(null, "7")).toBeNull();
	expect([signed(2), signed(0), signed(-1)]).toEqual(["+2", "0", "-1"]);
});

describe("the export", () => {
	it("leaves days empty that a count did not cover yet", () => {
		expect(insightsCsv(insights()).split("\r\n")).toEqual([
			"Date,Post views,Profile views,Viewers,Likes,Replies,Shares,Followers,Follows,Unfollows,Link clicks",
			"2026-12-29,7,,5,,0,0,,,,",
			"2026-12-30,3,0,0,2,0,0,5,1,0,0",
			"",
		]);
	});

	it("holds no name, no post text and no viewer", () => {
		expect(insightsCsv(insights({ name: "=Ada" }))).not.toContain("Ada");
		expect(insightsFileName(insights())).toBe(
			"updatenight-insights-2026-12-29-to-2026-12-30.csv"
		);
	});
});
