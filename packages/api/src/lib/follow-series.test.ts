import { describe, expect, it } from "bun:test";
import {
	chartDates,
	earliestDay,
	followChanges,
	followStatsDays,
} from "./follow-series.ts";

const DATES = ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];

describe("chartDates", () => {
	it("starts at the first tracked day, never before", () => {
		expect(chartDates(DATES, "2026-12-12")).toEqual([
			"2026-12-12",
			"2026-12-13",
		]);
	});

	it("keeps the whole range when tracking began before it", () => {
		expect(chartDates(DATES, "2026-11-01")).toEqual(DATES);
	});

	it("shows no days while nothing is tracked", () => {
		expect(chartDates(DATES, null)).toEqual([]);
	});
});

describe("earliestDay", () => {
	it("takes the earlier day, or the one there is", () => {
		expect(earliestDay("2026-12-12", "2026-12-10")).toBe("2026-12-10");
		expect(earliestDay(null, "2026-12-11")).toBe("2026-12-11");
		expect(earliestDay("2026-12-11", undefined)).toBe("2026-12-11");
		expect(earliestDay(null, null)).toBeNull();
	});
});

describe("followStatsDays", () => {
	it("works the follower count back from today", () => {
		const days = followStatsDays(
			DATES.slice(1),
			[
				{ day: "2026-12-12", follows: 3, unfollows: 1 },
				{ day: "2026-12-13", follows: 1 },
			],
			[{ date: "2026-12-13", uniqueViewers: 2, views: 5 }],
			5
		);
		expect(days).toEqual([
			{
				date: "2026-12-11",
				followers: 2,
				gained: 0,
				lost: 0,
				uniqueViewers: 0,
				views: 0,
			},
			{
				date: "2026-12-12",
				followers: 4,
				gained: 3,
				lost: 1,
				uniqueViewers: 0,
				views: 0,
			},
			{
				date: "2026-12-13",
				followers: 5,
				gained: 1,
				lost: 0,
				uniqueViewers: 2,
				views: 5,
			},
		]);
	});

	it("never shows fewer than zero followers", () => {
		const days = followStatsDays(
			["2026-12-12", "2026-12-13"],
			[{ day: "2026-12-13", follows: 4 }],
			[],
			1
		);
		expect(days.map((day) => day.followers)).toEqual([0, 1]);
	});

	it("has no days when there are no chart days", () => {
		expect(followStatsDays([], [], [], 3)).toEqual([]);
	});
});

describe("followChanges", () => {
	it("adds up the follows and unfollows", () => {
		const days = followStatsDays(
			DATES,
			[
				{ day: "2026-12-10", follows: 2 },
				{ day: "2026-12-12", follows: 1, unfollows: 2 },
			],
			[],
			1
		);
		expect(followChanges(days)).toEqual({ gained: 3, lost: 2 });
	});
});
