import { describe, expect, it } from "bun:test";
import type { UsageDayRow } from "@updatenight/types/usage";
import { dayNumber } from "./usage-schemas.ts";
import {
	periodStart,
	rankLeaderboard,
	summarizeUsage,
	USAGE_SERIES_DAYS,
	usageStreaks,
} from "./usage-stats.ts";

const TODAY = dayNumber("2026-12-11") as number;

function row(overrides: Partial<UsageDayRow> = {}): UsageDayRow {
	return {
		cacheReadTokens: 0,
		cacheWriteTokens: 0,
		costUsd: 1,
		day: "2026-12-11",
		inputTokens: 100,
		model: "claude-opus-4-5",
		outputTokens: 50,
		project: "updatenight",
		tool: "claude-code",
		...overrides,
	};
}

describe("usage streaks", () => {
	it("counts the run that ends today", () => {
		expect(
			usageStreaks(["2026-12-09", "2026-12-10", "2026-12-11"], TODAY)
		).toEqual({ current: 3, longest: 3 });
	});

	it("keeps the current run alive through yesterday", () => {
		expect(usageStreaks(["2026-12-09", "2026-12-10"], TODAY)).toEqual({
			current: 2,
			longest: 2,
		});
	});

	it("drops the current run after a day without usage", () => {
		expect(usageStreaks(["2026-12-08", "2026-12-09"], TODAY)).toEqual({
			current: 0,
			longest: 2,
		});
	});

	it("finds the longest run anywhere and ignores repeats and order", () => {
		const days = [
			"2026-12-11",
			"2026-11-01",
			"2026-11-02",
			"2026-11-03",
			"2026-11-02",
			"2026-11-05",
			"2026-12-10",
		];
		expect(usageStreaks(days, TODAY)).toEqual({ current: 2, longest: 3 });
	});

	it("runs across a month and a year end", () => {
		const days = ["2025-12-30", "2025-12-31", "2026-01-01", "2026-01-02"];
		expect(usageStreaks(days, TODAY).longest).toBe(4);
	});

	it("is zero without days", () => {
		expect(usageStreaks([], TODAY)).toEqual({ current: 0, longest: 0 });
	});
});

describe("usage summary", () => {
	it("adds up totals, tools, models and projects", () => {
		const summary = summarizeUsage(
			[
				row({ cacheReadTokens: 1000, costUsd: 2.5 }),
				row({ costUsd: 0.5, model: "gpt-5", tool: "codex" }),
				row({ day: "2026-12-10", project: "site", costUsd: 4 }),
			],
			TODAY
		);

		expect(summary.totals.tokens).toBe(1450);
		expect(summary.totals.costUsd).toBe(7);
		expect(summary.totals.activeDays).toBe(2);
		expect(summary.byTool.map((tool) => [tool.tool, tool.name])).toEqual([
			["claude-code", "Claude Code"],
			["codex", "Codex"],
		]);
		expect(summary.byModel[0]?.model).toBe("claude-opus-4-5");
		expect(summary.projects.map((project) => project.project)).toEqual([
			"site",
			"updatenight",
		]);
		expect(summary.streak).toEqual({ current: 2, longest: 2 });
		expect(summary.firstDay).toBe("2026-12-10");
		expect(summary.lastDay).toBe("2026-12-11");
	});

	it("draws 90 days that end today, with empty days as zero", () => {
		const summary = summarizeUsage([row({ day: "2026-12-01" })], TODAY);

		expect(summary.daily).toHaveLength(USAGE_SERIES_DAYS);
		expect(summary.daily.at(-1)?.day).toBe("2026-12-11");
		expect(summary.daily.find((day) => day.day === "2026-12-01")?.tokens).toBe(
			150
		);
		expect(summary.daily.find((day) => day.day === "2026-12-02")?.tokens).toBe(
			0
		);
	});

	it("ends on tomorrow when the owner's local day is already there", () => {
		const summary = summarizeUsage([row({ day: "2026-12-12" })], TODAY);

		expect(summary.daily.at(-1)?.day).toBe("2026-12-12");
	});
});

describe("leaderboard periods", () => {
	it("starts today, six days back, or never", () => {
		expect(periodStart("day", TODAY)).toBe("2026-12-11");
		expect(periodStart("week", TODAY)).toBe("2026-12-05");
		expect(periodStart("all", TODAY)).toBeNull();
	});
});

describe("leaderboard ranking", () => {
	const people = [
		{ avatar: null, handle: "ada", name: "Ada", userId: "u-ada" },
		{ avatar: null, handle: "grace", name: "Grace", userId: "u-grace" },
	];

	it("never shows anybody who is not opted in, whatever the rows say", () => {
		const rows = rankLeaderboard(
			[
				{ costUsd: 900, tokens: 9_000_000, tool: "codex", userId: "u-hidden" },
				{ costUsd: 1, tokens: 10, tool: "codex", userId: "u-ada" },
			],
			people,
			"tokens",
			10
		);

		expect(rows.map((item) => item.handle)).toEqual(["ada"]);
		expect(JSON.stringify(rows)).not.toContain("u-hidden");
		expect(JSON.stringify(rows)).not.toContain("u-ada");
	});

	it("ranks by tokens or by spend and names the top tool", () => {
		const groups = [
			{ costUsd: 1, tokens: 500, tool: "claude-code", userId: "u-ada" },
			{ costUsd: 3, tokens: 100, tool: "codex", userId: "u-ada" },
			{ costUsd: 10, tokens: 300, tool: "gemini-cli", userId: "u-grace" },
		];

		const byTokens = rankLeaderboard(groups, people, "tokens", 10);
		expect(byTokens.map((item) => [item.rank, item.handle])).toEqual([
			[1, "ada"],
			[2, "grace"],
		]);
		expect(byTokens[0]).toMatchObject({
			costUsd: 4,
			tokens: 600,
			topTool: "claude-code",
			topToolName: "Claude Code",
		});

		const bySpend = rankLeaderboard(groups, people, "spend", 1);
		expect(bySpend.map((item) => item.handle)).toEqual(["grace"]);
	});

	it("leaves out people with nothing to rank by", () => {
		const rows = rankLeaderboard(
			[{ costUsd: 0, tokens: 100, tool: "codex", userId: "u-ada" }],
			people,
			"spend",
			10
		);

		expect(rows).toEqual([]);
	});
});
