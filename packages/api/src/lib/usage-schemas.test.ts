import { describe, expect, it } from "bun:test";
import {
	USAGE_NAME_MAX,
	USAGE_SYNC_MAX_DAYS,
	USAGE_SYNC_MAX_ROWS,
	type UsageDayRow,
} from "@updatenight/types/usage";
import {
	dayNumber,
	dayString,
	leaderboardQuerySchema,
	mergeUsageRows,
	todayNumber,
	USAGE_MAX_TOKENS,
	usageSettingsSchema,
	usageSyncSchema,
} from "./usage-schemas.ts";

const today = todayNumber();

function row(overrides: Partial<UsageDayRow> = {}): UsageDayRow {
	return {
		cacheReadTokens: 10,
		cacheWriteTokens: 5,
		costUsd: 0.25,
		day: dayString(today),
		inputTokens: 100,
		model: "claude-sonnet-4-5",
		outputTokens: 40,
		project: "updatenight",
		tool: "claude-code",
		...overrides,
	};
}

function sync(rows: unknown[]) {
	return usageSyncSchema.safeParse({ pricesAsOf: "2026-12-01", rows });
}

describe("usage sync validation", () => {
	it("accepts a plain sync", () => {
		expect(sync([row(), row({ tool: "codex", model: "gpt-5" })]).success).toBe(
			true
		);
	});

	it("accepts work outside a named folder as an empty project", () => {
		expect(sync([row({ project: "" })]).success).toBe(true);
	});

	it.each([
		"/home/ada/updatenight",
		"C:\\Users\\ada\\updatenight",
		"code/updatenight",
		"C:",
		"file:updatenight",
	])("refuses the path %p as a project", (project) => {
		expect(sync([row({ project })]).success).toBe(false);
	});

	it("refuses names over the limit and control characters", () => {
		expect(
			sync([row({ project: "p".repeat(USAGE_NAME_MAX + 1) })]).success
		).toBe(false);
		expect(sync([row({ model: "m".repeat(USAGE_NAME_MAX + 1) })]).success).toBe(
			false
		);
		expect(sync([row({ model: "" })]).success).toBe(false);
		expect(sync([row({ project: "a\nb" })]).success).toBe(false);
	});

	it("refuses a tool the CLI does not read", () => {
		expect(sync([{ ...row(), tool: "notepad" }]).success).toBe(false);
	});

	it("refuses negative, fractional, endless and huge numbers", () => {
		expect(sync([row({ inputTokens: -1 })]).success).toBe(false);
		expect(sync([row({ outputTokens: 1.5 })]).success).toBe(false);
		expect(sync([row({ costUsd: -0.01 })]).success).toBe(false);
		expect(sync([row({ costUsd: Number.POSITIVE_INFINITY })]).success).toBe(
			false
		);
		expect(sync([row({ cacheReadTokens: USAGE_MAX_TOKENS + 1 })]).success).toBe(
			false
		);
	});

	it("refuses days in the future, too old or not real", () => {
		expect(sync([row({ day: dayString(today + 1) })]).success).toBe(true);
		expect(sync([row({ day: dayString(today + 2) })]).success).toBe(false);
		expect(
			sync([row({ day: dayString(today - USAGE_SYNC_MAX_DAYS) })]).success
		).toBe(true);
		expect(
			sync([row({ day: dayString(today - USAGE_SYNC_MAX_DAYS - 1) })]).success
		).toBe(false);
		expect(sync([row({ day: "2026-02-30" })]).success).toBe(false);
		expect(sync([row({ day: "11/12/2026" })]).success).toBe(false);
	});

	it("refuses more rows than one sync may send", () => {
		const rows = Array.from({ length: USAGE_SYNC_MAX_ROWS + 1 }, () => row());
		expect(sync(rows).success).toBe(false);
		expect(sync(rows.slice(1)).success).toBe(true);
	});

	it("takes a random id as the computer, and never a name", () => {
		const body = { pricesAsOf: "2026-12-01", rows: [row()] };
		const device = crypto.randomUUID();

		expect(usageSyncSchema.parse({ ...body, device }).device).toBe(device);
		expect(usageSyncSchema.parse(body).device).toBeUndefined();
		for (const name of ["", "adas-laptop", "DESKTOP-1234567"]) {
			expect(usageSyncSchema.safeParse({ ...body, device: name }).success).toBe(
				false
			);
		}
	});

	it("needs the date of the price table", () => {
		expect(usageSyncSchema.safeParse({ rows: [row()] }).success).toBe(false);
	});
});

describe("merging rows of one key", () => {
	it("adds up two folders with the same name on the same day", () => {
		const merged = mergeUsageRows([
			row(),
			row({ costUsd: 1, inputTokens: 1 }),
			row({ tool: "codex" }),
		]);

		expect(merged).toHaveLength(2);
		expect(merged[0]).toMatchObject({ costUsd: 1.25, inputTokens: 101 });
	});
});

describe("dates", () => {
	it("round-trips day numbers", () => {
		const day = dayNumber("2026-12-11");
		expect(day).not.toBeNull();
		expect(dayString(day as number)).toBe("2026-12-11");
	});
});

describe("settings and leaderboard queries", () => {
	it("takes only the two switches", () => {
		expect(usageSettingsSchema.safeParse({ usageSharing: true }).success).toBe(
			true
		);
		expect(
			usageSettingsSchema.safeParse({ usageSharing: true, userId: "x" }).success
		).toBe(false);
	});

	it("caps the board at 100 rows and knows its tabs", () => {
		expect(leaderboardQuerySchema.parse({})).toEqual({
			limit: 50,
			period: "week",
			rank: "tokens",
		});
		expect(leaderboardQuerySchema.safeParse({ limit: "101" }).success).toBe(
			false
		);
		expect(leaderboardQuerySchema.safeParse({ period: "year" }).success).toBe(
			false
		);
	});
});
