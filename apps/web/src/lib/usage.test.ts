import { describe, expect, test } from "bun:test";
import {
	barShares,
	formatDay,
	formatDays,
	formatTokens,
	formatUsd,
	hasUsage,
	leaderboardHref,
	leaderboardPeriod,
	leaderboardRank,
	projectLabel,
	type UsageSummary,
} from "./usage";

describe("formatTokens", () => {
	test("writes counts in a few characters", () => {
		expect(formatTokens(0)).toBe("0");
		expect(formatTokens(950)).toBe("950");
		expect(formatTokens(1000)).toBe("1K");
		expect(formatTokens(1234)).toBe("1.2K");
		expect(formatTokens(12_345)).toBe("12K");
		expect(formatTokens(123_456)).toBe("123K");
		expect(formatTokens(1_234_567)).toBe("1.2M");
		expect(formatTokens(1_000_000)).toBe("1M");
		expect(formatTokens(3_400_000_000)).toBe("3.4B");
	});

	test("rounds up into the next unit instead of writing 1000K", () => {
		expect(formatTokens(999_999)).toBe("1M");
		expect(formatTokens(999_499)).toBe("999K");
	});

	test("treats nonsense as nothing", () => {
		expect(formatTokens(-5)).toBe("0");
		expect(formatTokens(Number.NaN)).toBe("0");
	});
});

describe("formatUsd", () => {
	test("writes cents under a thousand dollars and whole dollars over", () => {
		expect(formatUsd(0)).toBe("$0.00");
		expect(formatUsd(0.004)).toBe("<$0.01");
		expect(formatUsd(0.42)).toBe("$0.42");
		expect(formatUsd(18.2)).toBe("$18.20");
		expect(formatUsd(1240.4)).toBe("$1,240");
		expect(formatUsd(-1)).toBe("$0.00");
	});
});

describe("days", () => {
	test("labels a day in UTC", () => {
		expect(formatDay("2026-12-11")).toBe("Dec 11");
		expect(formatDay("2026-01-01")).toBe("Jan 1");
		expect(formatDay("not a day")).toBe("not a day");
	});

	test("counts days", () => {
		expect(formatDays(1)).toBe("1 day");
		expect(formatDays(0)).toBe("0 days");
		expect(formatDays(12)).toBe("12 days");
	});
});

describe("barShares", () => {
	test("scales to the largest value and keeps a sliver for small ones", () => {
		expect(barShares([0, 50, 100])).toEqual([0, 0.5, 1]);
		expect(barShares([1, 1000])).toEqual([0.02, 1]);
		expect(barShares([0, 0])).toEqual([0, 0]);
		expect(barShares([])).toEqual([]);
	});
});

describe("labels", () => {
	test("calls the unnamed project Other", () => {
		expect(projectLabel("")).toBe("Other");
		expect(projectLabel("updatenight")).toBe("updatenight");
	});

	test("knows when a summary has nothing to draw", () => {
		expect(hasUsage(null)).toBe(false);
		const empty = { totals: { activeDays: 0 } } as UsageSummary;
		expect(hasUsage(empty)).toBe(false);
		const some = { totals: { activeDays: 2 } } as UsageSummary;
		expect(hasUsage(some)).toBe(true);
	});
});

describe("leaderboard addresses", () => {
	test("reads tabs from the address with safe defaults", () => {
		expect(leaderboardRank("spend")).toBe("spend");
		expect(leaderboardRank("cost")).toBe("tokens");
		expect(leaderboardRank(undefined)).toBe("tokens");
		expect(leaderboardPeriod("day")).toBe("day");
		expect(leaderboardPeriod("all")).toBe("all");
		expect(leaderboardPeriod(["day"])).toBe("week");
	});

	test("leaves the defaults out of a tab's address", () => {
		expect(leaderboardHref("tokens", "week")).toBe("/leaderboard");
		expect(leaderboardHref("spend", "week")).toBe("/leaderboard?rank=spend");
		expect(leaderboardHref("tokens", "all")).toBe("/leaderboard?period=all");
		expect(leaderboardHref("spend", "day")).toBe(
			"/leaderboard?rank=spend&period=day"
		);
	});
});
