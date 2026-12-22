import { describe, expect, test } from "bun:test";
import {
	browserTimeZone,
	currentTimeZoneSetting,
	formatTime,
	isoToZonedInput,
	isPlainDay,
	isTimeZone,
	moveZonedInput,
	parseTimeZoneSetting,
	readTimeZoneCookie,
	timeZoneCookie,
	timeZoneNames,
	toValidDate,
	zonedDayKey,
	zonedDaysBetween,
	zonedInputToIso,
	zoneLongLabel,
	zoneOffsetLabel,
} from "./time-zone";

const SINGAPORE = "Asia/Singapore";
const NEW_YORK = "America/New_York";
// 12 Dec 2026, 07:30 in Singapore; 11 Dec 2026, 18:30 in New York.
const INSTANT = "2026-12-11T23:30:00.000Z";

describe("zones", () => {
	test("knows real zones and refuses everything else", () => {
		expect(isTimeZone(SINGAPORE)).toBe(true);
		expect(isTimeZone("UTC")).toBe(true);
		for (const wrong of ["", "Mars/Base", "+08:00", "a;b=c", null, 8]) {
			expect(isTimeZone(wrong)).toBe(false);
		}
		expect(isTimeZone(browserTimeZone())).toBe(true);
	});

	test("offers UTC first and each zone once", () => {
		const names = timeZoneNames();
		expect(names[0]).toBe("UTC");
		expect(names).toContain(SINGAPORE);
		expect(new Set(names).size).toBe(names.length);
	});

	test("names a zone with its offset of that day", () => {
		expect(zoneOffsetLabel(INSTANT, SINGAPORE)).toBe("GMT+8");
		expect(zoneOffsetLabel(INSTANT, NEW_YORK)).toBe("GMT-5");
		expect(zoneOffsetLabel("2026-07-01T12:00:00Z", NEW_YORK)).toBe("GMT-4");
		expect(zoneOffsetLabel(INSTANT, "Asia/Kolkata")).toBe("GMT+5:30");
		expect(zoneOffsetLabel(INSTANT, "UTC")).toBe("UTC");
		expect(zoneLongLabel(INSTANT, SINGAPORE)).toBe("Singapore time (GMT+8)");
		expect(zoneLongLabel(INSTANT, NEW_YORK)).toBe("New York time (GMT-5)");
		expect(zoneLongLabel(INSTANT, "UTC")).toBe("UTC");
		expect(zoneLongLabel(INSTANT, "Etc/GMT+8")).toBe("GMT-8");
	});
});

describe("the setting", () => {
	test("reads its own values and nothing else", () => {
		expect(parseTimeZoneSetting(`auto:${SINGAPORE}`)).toEqual({
			mode: "auto",
			zone: SINGAPORE,
		});
		expect(parseTimeZoneSetting(`fixed:${NEW_YORK}`)).toEqual({
			mode: "fixed",
			zone: NEW_YORK,
		});
		for (const wrong of [
			undefined,
			null,
			"",
			SINGAPORE,
			"auto:",
			"auto:Mars/Base",
			`other:${SINGAPORE}`,
			`auto:${SINGAPORE}:x`,
		]) {
			expect(parseTimeZoneSetting(wrong)).toBeNull();
		}
	});

	test("Auto follows the browser when the person travels", () => {
		expect(currentTimeZoneSetting(`auto:${SINGAPORE}`, NEW_YORK)).toEqual({
			mode: "auto",
			zone: NEW_YORK,
		});
		expect(currentTimeZoneSetting(null, SINGAPORE)).toEqual({
			mode: "auto",
			zone: SINGAPORE,
		});
	});

	test("a zone picked by hand stays", () => {
		expect(currentTimeZoneSetting(`fixed:${SINGAPORE}`, NEW_YORK)).toEqual({
			mode: "fixed",
			zone: SINGAPORE,
		});
	});

	test("goes through the cookie and back", () => {
		const cookie = timeZoneCookie({ mode: "fixed", zone: NEW_YORK }, true);
		expect(cookie).toBe(
			`un-tz=fixed:${NEW_YORK}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`
		);
		expect(timeZoneCookie({ mode: "auto", zone: "UTC" }, false)).not.toContain(
			"Secure"
		);
		expect(readTimeZoneCookie(`a=1; un-tz=fixed:${NEW_YORK}; b=2`)).toBe(
			`fixed:${NEW_YORK}`
		);
		expect(readTimeZoneCookie("un-tz=auto%3AAsia%2FSingapore")).toBe(
			`auto:${SINGAPORE}`
		);
		expect(readTimeZoneCookie("not-un-tz=auto:UTC")).toBeNull();
	});
});

describe("formatTime", () => {
	test("shows one instant in two zones, on two different days", () => {
		expect(formatTime(INSTANT, "date", SINGAPORE)).toBe("12 Dec 2026");
		expect(formatTime(INSTANT, "date", NEW_YORK)).toBe("11 Dec 2026");
		expect(formatTime(INSTANT, "dateTime", SINGAPORE)).toBe(
			"12 Dec 2026, 07:30"
		);
		expect(formatTime(INSTANT, "dateTime", NEW_YORK)).toBe(
			"11 Dec 2026, 18:30"
		);
		expect(formatTime(INSTANT, "time", NEW_YORK)).toBe("18:30");
		expect(formatTime(INSTANT, "shortMonthYear", SINGAPORE)).toBe("Dec 2026");
	});

	test("adds the zone name for events", () => {
		expect(
			formatTime(INSTANT, "eventTime", SINGAPORE, { zoneName: "short" })
		).toEndWith("GMT+8");
		const long = formatTime(INSTANT, "event", NEW_YORK, { zoneName: "long" });
		expect(long).toContain("Friday");
		expect(long).toContain("11 December");
		expect(long).toEndWith(", New York time (GMT-5)");
	});

	test("midnight is 00:00, not 24:00", () => {
		expect(formatTime("2026-12-11T16:00:00Z", "time", SINGAPORE)).toBe("00:00");
	});

	test("gives nothing for a missing or wrong time", () => {
		for (const wrong of [null, undefined, "", "soon"]) {
			expect(formatTime(wrong, "date", SINGAPORE)).toBe("");
			expect(toValidDate(wrong)).toBeNull();
		}
	});
});

describe("date inputs", () => {
	test("go from an instant to wall time and back in any zone", () => {
		for (const zone of [SINGAPORE, NEW_YORK, "Asia/Kolkata", "UTC"]) {
			for (const iso of [
				INSTANT,
				"2026-07-01T12:15:00.000Z",
				"2027-01-01T00:00:00.000Z",
			]) {
				expect(zonedInputToIso(isoToZonedInput(iso, zone), zone)).toBe(iso);
			}
		}
		expect(isoToZonedInput(INSTANT, SINGAPORE)).toBe("2026-12-12T07:30");
		expect(isoToZonedInput(INSTANT, NEW_YORK)).toBe("2026-12-11T18:30");
	});

	test("handle the hour the clocks skip and the hour they repeat", () => {
		// 02:30 does not exist on 8 March 2026 in New York: it is 03:30 EDT.
		expect(zonedInputToIso("2026-03-08T02:30", NEW_YORK)).toBe(
			"2026-03-08T07:30:00.000Z"
		);
		// 01:30 happens twice on 1 November 2026: the first one, in EDT.
		expect(zonedInputToIso("2026-11-01T01:30", NEW_YORK)).toBe(
			"2026-11-01T05:30:00.000Z"
		);
		expect(zonedInputToIso("2026-03-08T04:00", NEW_YORK)).toBe(
			"2026-03-08T08:00:00.000Z"
		);
	});

	test("give nothing for an empty or wrong value", () => {
		for (const wrong of [
			"",
			"tomorrow",
			"2026-12-12",
			"2026-13-45T99:99",
			"2026-02-30T10:00",
		]) {
			expect(zonedInputToIso(wrong, SINGAPORE)).toBeUndefined();
		}
		expect(isoToZonedInput("soon", SINGAPORE)).toBe("");
	});

	test("move a typed value to another zone without moving the instant", () => {
		expect(moveZonedInput("2026-12-12T07:30", SINGAPORE, NEW_YORK)).toBe(
			"2026-12-11T18:30"
		);
		expect(moveZonedInput("", SINGAPORE, NEW_YORK)).toBe("");
	});
});

describe("days", () => {
	test("belong to the zone", () => {
		expect(zonedDayKey(INSTANT, SINGAPORE)).toBe("2026-12-12");
		expect(zonedDayKey(INSTANT, NEW_YORK)).toBe("2026-12-11");
		expect(zonedDayKey("soon", NEW_YORK)).toBe("");
		const later = "2026-12-12T03:00:00.000Z";
		expect(zonedDaysBetween(INSTANT, later, SINGAPORE)).toBe(0);
		expect(zonedDaysBetween(INSTANT, later, NEW_YORK)).toBe(0);
		expect(zonedDaysBetween(INSTANT, later, "UTC")).toBe(1);
	});

	test("are plain when they were saved without a time", () => {
		expect(isPlainDay("2026-12-12")).toBe(true);
		expect(isPlainDay("2026-12-12T00:00:00.000Z")).toBe(true);
		expect(isPlainDay("2026-12-12T00:00:01.000Z")).toBe(false);
		expect(isPlainDay("soon")).toBe(false);
		expect(isPlainDay(null)).toBe(false);
	});
});
