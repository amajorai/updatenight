/**
 * Singapore time helpers. SGT is UTC+8 all year (no daylight saving), so
 * plain arithmetic is exact. Every outreach date rule is in SGT.
 */
import { DAY_MS, HOUR_MS, MINUTE_MS } from "./config.ts";

const SGT_OFFSET_MS = 8 * HOUR_MS;
const SATURDAY = 6;
const SUNDAY = 0;
const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The wall clock in SGT, as a Date whose UTC fields read as SGT. */
function sgtClock(at: Date): Date {
	return new Date(at.getTime() + SGT_OFFSET_MS);
}

/** The SGT calendar day, for example "2026-12-14". */
export function sgtDayKey(at: Date): string {
	return sgtClock(at).toISOString().slice(0, 10);
}

/** The SGT calendar year. */
export function sgtYear(at: Date): number {
	return sgtClock(at).getUTCFullYear();
}

/** Minutes since SGT midnight. */
export function sgtMinuteOfDay(at: Date): number {
	const clock = sgtClock(at);
	return clock.getUTCHours() * 60 + clock.getUTCMinutes();
}

/** True Monday to Friday in SGT. */
export function isSgtWeekday(at: Date): boolean {
	const day = sgtClock(at).getUTCDay();
	return day !== SATURDAY && day !== SUNDAY;
}

/** The instant of SGT midnight starting the given day key. */
export function sgtDayStart(dayKey: string): Date {
	const match = DAY_KEY_RE.exec(dayKey);
	if (!match) {
		throw new Error(`Not a day key: ${dayKey}`);
	}
	const utc = Date.UTC(
		Number(match[1]),
		Number(match[2]) - 1,
		Number(match[3])
	);
	return new Date(utc - SGT_OFFSET_MS);
}

/** SGT midnight of the day containing `at`. */
export function startOfSgtDay(at: Date): Date {
	return sgtDayStart(sgtDayKey(at));
}

/** SGT midnight of 1 January of the year containing `at`. */
export function startOfSgtYear(at: Date): Date {
	return sgtDayStart(`${sgtYear(at)}-01-01`);
}

/** An SGT wall-clock time, for example sgtAt("2026-12-14", 10, 0). */
export function sgtAt(dayKey: string, hour: number, minute = 0): Date {
	return new Date(
		sgtDayStart(dayKey).getTime() + hour * HOUR_MS + minute * MINUTE_MS
	);
}

/** Whole days from one instant to another. */
export function daysBetween(from: Date, to: Date): number {
	return Math.floor((to.getTime() - from.getTime()) / DAY_MS);
}

/**
 * The holiday pause: no sending from 24 December to 3 January inclusive
 * (SGT), every year (TARGETING section 1).
 */
export function inHolidayPause(at: Date): boolean {
	const key = sgtDayKey(at);
	const monthDay = key.slice(5);
	return monthDay >= "12-24" || monthDay <= "01-03";
}
