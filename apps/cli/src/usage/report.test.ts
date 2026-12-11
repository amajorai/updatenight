import { describe, expect, test } from "bun:test";
import type { UsageDayRow } from "@updatenight/types/usage";
import { parseCliArgs } from "../cli.ts";
import {
	formatDailyChart,
	formatTokens,
	formatUsageReport,
	formatUsd,
	groupUsage,
} from "./report.ts";

const row = (overrides: Partial<UsageDayRow>): UsageDayRow => ({
	cacheReadTokens: 0,
	cacheWriteTokens: 0,
	costUsd: 1.5,
	day: "2026-12-11",
	inputTokens: 1000,
	model: "claude-opus-5-5",
	outputTokens: 0,
	project: "sample-app",
	tool: "claude-code",
	...overrides,
});

describe("number formatting", () => {
	test("shortens token counts and prints dollars", () => {
		expect(formatTokens(950)).toBe("950");
		expect(formatTokens(12_345)).toBe("12.3K");
		expect(formatTokens(4_560_000)).toBe("4.56M");
		expect(formatTokens(1_200_000_000)).toBe("1.20B");
		expect(formatUsd(1234.567)).toBe("$1,234.57");
	});
});

describe("groupUsage", () => {
	test("orders days newest first and other groups by tokens", () => {
		const rows = [
			row({ day: "2026-12-10" }),
			row({ inputTokens: 5000, project: "big-app" }),
		];
		expect(groupUsage(rows, "day").map((group) => group.name)).toEqual([
			"2026-12-11",
			"2026-12-10",
		]);
		expect(groupUsage(rows, "project").map((group) => group.name)).toEqual([
			"big-app",
			"sample-app",
		]);
		expect(groupUsage(rows, "tool")[0]?.name).toBe("Claude Code");
	});
});

describe("formatUsageReport", () => {
	const days = ["2026-12-10", "2026-12-11"];

	test("prints totals, a chart and every table", () => {
		const text = formatUsageReport({
			by: null,
			days,
			rows: [row({}), row({ costUsd: 0, model: "local-model" })],
		});
		expect(text).toContain("Total 2.00K tokens · $1.50");
		expect(text).toContain(
			"No price (not in cost, marked *): local-model 1.00K",
		);
		expect(text).toContain("Daily tokens");
		for (const heading of ["DAY (LAST 2)", "TOOL", "MODEL", "PROJECT"]) {
			expect(text).toContain(heading);
		}
		expect(text).toMatch(/local-model .* no price/);
		expect(text).toMatch(/sample-app .* \$1\.50\*/);
	});

	test("prints one table with --by", () => {
		const text = formatUsageReport({ by: "model", days, rows: [row({})] });
		expect(text).toContain("MODEL");
		expect(text).not.toContain("Daily tokens");
		expect(text).not.toContain("PROJECT");
	});

	test("says so when there is nothing", () => {
		expect(formatUsageReport({ by: null, days, rows: [] })).toContain(
			"No token usage found",
		);
	});

	test("draws plain-text bars scaled to the busiest day", () => {
		const lines = formatDailyChart(
			[row({ day: "2026-12-10", inputTokens: 500 }), row({})],
			days,
		);
		expect(lines[0]).toContain(`${"#".repeat(20)} `);
		expect(lines[1]).toContain("#".repeat(40));
	});
});

describe("un usage arguments", () => {
	test("defaults to 30 days and the full report", () => {
		expect(parseCliArgs(["usage"])).toEqual({
			by: null,
			command: "usage",
			days: 30,
			json: false,
			sync: false,
		});
		expect(
			parseCliArgs(["usage", "-d", "7", "--by", "tool", "--json"]),
		).toEqual({
			by: "tool",
			command: "usage",
			days: 7,
			json: true,
			sync: false,
		});
	});

	test("rejects bad values and mixing --sync with view options", () => {
		expect(() => parseCliArgs(["usage", "--by", "week"])).toThrow("--by");
		expect(() => parseCliArgs(["usage", "--days", "0"])).toThrow("--days");
		expect(() => parseCliArgs(["usage", "--sync", "--json"])).toThrow("--sync");
		expect(parseCliArgs(["usage", "--sync"])).toMatchObject({ sync: true });
	});
});
