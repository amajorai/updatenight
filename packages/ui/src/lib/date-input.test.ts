import { describe, expect, test } from "bun:test";
import {
	dayDate,
	dayKey,
	readDate,
	readTime,
	showDate,
	splitDate,
	timeChoices,
} from "@updatenight/ui/lib/date-input";

describe("readDate", () => {
	test("reads a day however it is written", () => {
		for (const text of [
			"2026-12-12",
			"12 Dec 2026",
			"12 december 2026",
			"12th Dec, 2026",
			"Dec 12, 2026",
			"December 12 2026",
			"Sat, 12 Dec 2026",
			"12/12/2026",
			"12.12.26",
		]) {
			expect(readDate(text)).toBe("2026-12-12");
		}
		expect(readDate("3 Sept 2026")).toBe("2026-09-03");
	});

	test("numbers follow the browser's order, unless only one can be true", () => {
		expect(readDate("1/2/2027")).toBe("2027-02-01");
		expect(readDate("1/2/2027", { monthFirst: true })).toBe("2027-01-02");
		expect(readDate("25/12/2027", { monthFirst: true })).toBe("2027-12-25");
		expect(readDate("12/25/2027")).toBe("2027-12-25");
	});

	test("a day without a year is in this year", () => {
		expect(readDate("5 Mar", { thisYear: 2027 })).toBe("2027-03-05");
	});

	test("turns down what is not a day", () => {
		for (const text of [
			"",
			"soon",
			"30 Feb 2026",
			"2026-13-01",
			"12 Foo 2026",
		]) {
			expect(readDate(text)).toBe("");
		}
		expect(readDate("12 Dec 2026, 19:30")).toBe("");
	});

	test("reads the time with it", () => {
		const withTime = true;
		for (const text of [
			"2026-12-12T19:30",
			"2026-12-12 19:30",
			"12 Dec 2026, 19:30",
			"12 Dec 2026 at 7:30 pm",
			"Dec 12, 2026, 7.30pm",
			"12/12/2026 1930",
		]) {
			expect(readDate(text, { withTime })).toBe("2026-12-12T19:30");
		}
		expect(readDate("5 Mar 18:00", { thisYear: 2027, withTime })).toBe(
			"2027-03-05T18:00"
		);
		expect(readDate("12 Dec 2026", { withTime })).toBe("2026-12-12T09:00");
		expect(readDate("12 Dec 2026, 25:00", { withTime })).toBe("");
	});

	test("reads back what it shows", () => {
		for (const value of ["2026-01-09", "2026-05-31", "2030-09-10"]) {
			expect(readDate(showDate(value))).toBe(value);
			expect(readDate(showDate(`${value}T08:05`), { withTime: true })).toBe(
				`${value}T08:05`
			);
		}
	});
});

test("readTime", () => {
	expect(readTime("18:30")).toBe("18:30");
	expect(readTime("9.05")).toBe("09:05");
	expect(readTime("7pm")).toBe("19:00");
	expect(readTime("12 am")).toBe("00:00");
	expect(readTime("12:15 pm")).toBe("12:15");
	expect(readTime("0930")).toBe("09:30");
	for (const text of ["", "7", "24:00", "13 pm", "12:60", "noon"]) {
		expect(readTime(text)).toBe("");
	}
});

test("showDate", () => {
	expect(showDate("2026-12-02")).toBe("2 Dec 2026");
	expect(showDate("2026-12-02T09:00")).toBe("2 Dec 2026, 09:00");
	expect(showDate("")).toBe("");
});

test("the calendar's days and back", () => {
	expect(dayKey(new Date(2026, 1, 3))).toBe("2026-02-03");
	const date = dayDate("2026-02-03T10:00");
	expect(date && dayKey(date)).toBe("2026-02-03");
	expect(dayDate("")).toBeUndefined();
	expect(splitDate("2026-02-03T10:00")).toEqual({
		day: "2026-02-03",
		time: "10:00",
	});
});

test("timeChoices adds a time between the half hours", () => {
	expect(timeChoices()).toHaveLength(48);
	expect(timeChoices("09:30")).toHaveLength(48);
	expect(timeChoices("09:45").indexOf("09:45")).toBe(20);
});
