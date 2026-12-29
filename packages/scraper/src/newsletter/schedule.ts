/**
 * When an issue is due and what it covers. Send times are wall clock times
 * in the newsletter's time zone; an issue is named after its local day.
 */
import type { NewsletterKind } from "@updatenight/types/newsletter";
import type { NewsletterSettings } from "./config.ts";

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
const DAYS_PER_WEEK = 7;
/** For You goes out this many days after the weekly, at the same hour. */
const FOR_YOU_DAYS_AFTER_WEEKLY = 4;

/**
 * How late an issue may still go out. After a longer outage its time has
 * passed: the next issue covers the news, and nobody gets yesterday's
 * digest right before today's.
 */
export const SEND_GRACE_MS: Record<NewsletterKind, number> = {
	weekly: 2 * DAY_MS,
	daily: 6 * HOUR_MS,
	"for-you": 2 * DAY_MS,
};

/** How far back an issue looks for its picks. */
export const WINDOW_MS: Record<NewsletterKind, number> = {
	weekly: DAYS_PER_WEEK * DAY_MS,
	daily: DAY_MS,
	"for-you": DAYS_PER_WEEK * DAY_MS,
};

export interface IssuePeriod {
	kind: NewsletterKind;
	/** The local day of the send, "2026-12-05". */
	periodKey: string;
	scheduledAt: Date;
	/** "weekly-2026-12-05". */
	slug: string;
	windowEnd: Date;
	windowStart: Date;
}

interface LocalParts {
	day: number;
	hour: number;
	minute: number;
	month: number;
	second: number;
	year: number;
}

type Schedule = Pick<
	NewsletterSettings,
	"dailyHour" | "timezone" | "weeklyDay" | "weeklyHour"
>;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(zone: string): Intl.DateTimeFormat {
	let found = formatters.get(zone);
	if (!found) {
		found = new Intl.DateTimeFormat("en-US", {
			timeZone: zone,
			hourCycle: "h23",
			year: "numeric",
			month: "numeric",
			day: "numeric",
			hour: "numeric",
			minute: "numeric",
			second: "numeric",
		});
		formatters.set(zone, found);
	}
	return found;
}

/** The wall clock of `at` in a time zone. */
export function localParts(at: Date, zone: string): LocalParts {
	const parts: Record<string, number> = {};
	for (const part of formatter(zone).formatToParts(at)) {
		if (part.type !== "literal") {
			parts[part.type] = Number(part.value);
		}
	}
	return {
		year: parts.year ?? 0,
		month: parts.month ?? 0,
		day: parts.day ?? 0,
		hour: parts.hour ?? 0,
		minute: parts.minute ?? 0,
		second: parts.second ?? 0,
	};
}

/** The instant of a wall clock hour of a local day in a time zone. */
export function zonedTime(
	local: { day: number; hour: number; month: number; year: number },
	zone: string
): Date {
	const wanted = Date.UTC(local.year, local.month - 1, local.day, local.hour);
	// The zone's distance from UTC at the first guess, then once more at the
	// corrected time, which settles a guess that fell across a clock change.
	let at = wanted;
	for (let pass = 0; pass < 2; pass++) {
		const shown = localParts(new Date(at), zone);
		const shownAt = Date.UTC(
			shown.year,
			shown.month - 1,
			shown.day,
			shown.hour,
			shown.minute,
			shown.second
		);
		at += wanted - shownAt;
	}
	return new Date(at);
}

function twoDigits(value: number): string {
	return String(value).padStart(2, "0");
}

function dayKey(local: { day: number; month: number; year: number }): string {
	return `${local.year}-${twoDigits(local.month)}-${twoDigits(local.day)}`;
}

/** The local day `days` after a local day (negative goes back). */
function shiftDay(
	local: { day: number; month: number; year: number },
	days: number
): { day: number; month: number; weekday: number; year: number } {
	const shifted = new Date(
		Date.UTC(local.year, local.month - 1, local.day + days)
	);
	return {
		year: shifted.getUTCFullYear(),
		month: shifted.getUTCMonth() + 1,
		day: shifted.getUTCDate(),
		weekday: shifted.getUTCDay(),
	};
}

function periodAt(
	kind: NewsletterKind,
	local: { day: number; month: number; year: number },
	hour: number,
	zone: string
): IssuePeriod {
	const scheduledAt = zonedTime({ ...local, hour }, zone);
	const periodKey = dayKey(local);
	return {
		kind,
		periodKey,
		slug: `${kind}-${periodKey}`,
		scheduledAt,
		windowEnd: scheduledAt,
		windowStart: new Date(scheduledAt.getTime() - WINDOW_MS[kind]),
	};
}

/** The weekday a kind goes out on, 0 is Sunday; null is every day. */
function sendWeekday(kind: NewsletterKind, schedule: Schedule): number | null {
	if (kind === "daily") {
		return null;
	}
	return kind === "weekly"
		? schedule.weeklyDay
		: (schedule.weeklyDay + FOR_YOU_DAYS_AFTER_WEEKLY) % DAYS_PER_WEEK;
}

/**
 * The send of a kind `offset` sends away from the last one at or before
 * `now`. 0 is that last send, 1 the one after it.
 */
function periodNear(
	kind: NewsletterKind,
	schedule: Schedule,
	now: Date,
	offset: 0 | 1
): IssuePeriod {
	const zone = schedule.timezone;
	const today = localParts(now, zone);
	const weekday = sendWeekday(kind, schedule);
	const hour = weekday === null ? schedule.dailyHour : schedule.weeklyHour;
	const step = weekday === null ? 1 : DAYS_PER_WEEK;
	// Walk back from tomorrow to the first send day whose time has come.
	for (let back = -1; back <= DAYS_PER_WEEK + 1; back++) {
		const day = shiftDay(today, -back);
		if (weekday !== null && day.weekday !== weekday) {
			continue;
		}
		const period = periodAt(kind, day, hour, zone);
		if (period.scheduledAt.getTime() <= now.getTime()) {
			return offset === 0
				? period
				: periodAt(kind, shiftDay(day, step), hour, zone);
		}
	}
	throw new Error("No send time found: the schedule settings are wrong");
}

/** The last send of a kind at or before `now`. */
export function lastPeriod(
	kind: NewsletterKind,
	schedule: Schedule,
	now: Date
): IssuePeriod {
	return periodNear(kind, schedule, now, 0);
}

/** The next send of a kind after `now`. */
export function nextPeriod(
	kind: NewsletterKind,
	schedule: Schedule,
	now: Date
): IssuePeriod {
	return periodNear(kind, schedule, now, 1);
}

/**
 * The send that is due at `now`, which is the last one while it is not
 * later than its grace time. Null when the last send is too long ago.
 */
export function duePeriod(
	kind: NewsletterKind,
	schedule: Schedule,
	now: Date
): IssuePeriod | null {
	const period = lastPeriod(kind, schedule, now);
	const late = now.getTime() - period.scheduledAt.getTime();
	return late <= SEND_GRACE_MS[kind] ? period : null;
}
