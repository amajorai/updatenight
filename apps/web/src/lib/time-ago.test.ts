import { describe, expect, test } from "bun:test";
import { exactTime, timeAgo } from "./time-ago";

const LATE_EVENING = /11:42\s?pm/i;

describe("timeAgo", () => {
	const now = Date.parse("2026-12-04T12:00:00.000Z");
	const ago = (ms: number) => timeAgo(new Date(now - ms), now);
	const minute = 60_000;
	const hour = 60 * minute;
	const day = 24 * hour;

	test("says just now inside the first minute", () => {
		expect(ago(0)).toBe("just now");
		expect(ago(59_000)).toBe("just now");
	});

	test("says just now for a moment ahead of the clock", () => {
		expect(ago(-5 * minute)).toBe("just now");
	});

	test("counts minutes, hours and days, rounding down", () => {
		expect(ago(minute)).toBe("1m ago");
		expect(ago(59 * minute + 59_000)).toBe("59m ago");
		expect(ago(hour)).toBe("1h ago");
		expect(ago(23 * hour + 59 * minute)).toBe("23h ago");
		expect(ago(day)).toBe("1d ago");
		expect(ago(6 * day + 23 * hour)).toBe("6d ago");
	});

	test("counts weeks, months and years for older moments", () => {
		expect(ago(7 * day)).toBe("1w ago");
		expect(ago(29 * day)).toBe("4w ago");
		expect(ago(30 * day)).toBe("1mo ago");
		expect(ago(364 * day)).toBe("12mo ago");
		expect(ago(365 * day)).toBe("1y ago");
		expect(ago(800 * day)).toBe("2y ago");
	});

	test("takes an ISO string", () => {
		expect(timeAgo("2026-12-04T09:00:00.000Z", now)).toBe("3h ago");
	});

	test("returns null for an invalid date", () => {
		expect(timeAgo("nope", now)).toBeNull();
	});
});

describe("exactTime", () => {
	test("gives weekday, date and time in the asked time zone", () => {
		const text = exactTime("2026-12-03T15:42:00.000Z", "Asia/Singapore");
		expect(text).toContain("Thu");
		expect(text).toContain("3 Dec 2026");
		expect(text).toMatch(LATE_EVENING);
	});

	test("returns null for an invalid date", () => {
		expect(exactTime("nope")).toBeNull();
	});
});
