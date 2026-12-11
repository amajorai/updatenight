import { describe, expect, test } from "bun:test";
import type { UsageEvent } from "./event.ts";
import { buildDayRows, localDay, windowDays, windowStart } from "./rows.ts";

const at = (year: number, month: number, day: number, hour: number): number =>
	new Date(year, month - 1, day, hour).getTime();

const event = (overrides: Partial<UsageEvent>): UsageEvent => ({
	cacheReadTokens: 0,
	cacheWrite1hTokens: 0,
	cacheWriteTokens: 0,
	fast: false,
	inputTokens: 1_000_000,
	model: "claude-opus-5-5",
	outputTokens: 0,
	project: "sample-app",
	time: at(2026, 12, 1, 10),
	tool: "claude-code",
	usOnly: false,
	...overrides,
});

describe("buildDayRows", () => {
	test("adds up requests by local day, tool, model and project", () => {
		const rows = buildDayRows([
			event({}),
			event({ outputTokens: 10, time: at(2026, 12, 1, 23) }),
			event({ time: at(2026, 12, 2, 0) }),
			event({ project: "other-app" }),
			event({ model: "gpt-5.5", tool: "codex" }),
			event({ inputTokens: 0 }),
		]);
		expect(rows).toHaveLength(4);
		expect(
			rows.find(
				(row) => row.project === "sample-app" && row.tool === "claude-code",
			),
		).toEqual({
			cacheReadTokens: 0,
			cacheWriteTokens: 0,
			costUsd: 8.0002,
			day: "2026-12-01",
			inputTokens: 2_000_000,
			model: "claude-opus-5-5",
			outputTokens: 10,
			project: "sample-app",
			tool: "claude-code",
		});
		expect(rows.map((row) => row.day)).toEqual([
			"2026-12-01",
			"2026-12-01",
			"2026-12-01",
			"2026-12-02",
		]);
	});

	test("keeps unpriced models with a cost of 0", () => {
		const [row] = buildDayRows([event({ model: "local-model" })]);
		expect(row?.costUsd).toBe(0);
		expect(row?.inputTokens).toBe(1_000_000);
	});
});

describe("day windows", () => {
	test("a window of N days ends today and starts at local midnight", () => {
		const now = new Date(2026, 11, 11, 15, 30);
		expect(windowStart(1, now)).toBe(at(2026, 12, 11, 0));
		expect(localDay(windowStart(30, now))).toBe("2026-11-12");
		const days = windowDays(30, now);
		expect(days).toHaveLength(30);
		expect(days[0]).toBe("2026-11-12");
		expect(days.at(-1)).toBe("2026-12-11");
	});
});
