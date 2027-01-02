/**
 * Typed dates and times. A date field keeps the same values the browser's
 * own fields did ("2026-12-12" and "2026-12-12T19:30", wall time without a
 * zone), and reads and shows them as people write them. Pure, no zone here:
 * lib/time-zone.ts turns a value into an instant.
 */

const MONTHS = [
	"january",
	"february",
	"march",
	"april",
	"may",
	"june",
	"july",
	"august",
	"september",
	"october",
	"november",
	"december",
];

const ISO_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[t\s,]+(.+))?$/i;
/** "12 Dec 2026" and "12 December" */
const DAY_FIRST_RE =
	/^(\d{1,2})(?:st|nd|rd|th)?[\s.-]+([a-z]{3,9})\.?(?:[\s,.-]+(\d{4})(?![\d:]))?(?:[\s,]+(?:at\s+)?(.+))?$/i;
/** "Dec 12, 2026" and "December 12" */
const MONTH_FIRST_RE =
	/^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:[\s,]+(\d{4})(?![\d:]))?(?:[\s,]+(?:at\s+)?(.+))?$/i;
/** "12/12/2026", "12.12.26" */
const NUMBERS_RE =
	/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:[\s,]+(?:at\s+)?(.+))?$/i;
const WEEKDAY_RE = /^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*[\s,.]+/i;
const TIME_RE =
	/^(\d{1,2})(?:[:.h](\d{2})(?::\d{2}(?:\.\d+)?)?)?\s*(am|pm|a\.m\.|p\.m\.)?$/i;
const SHORT_TIME_RE = /^(\d{1,2})(\d{2})\s*(am|pm)?$/i;
const VALUE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/;

const two = (value: number) => String(value).padStart(2, "0");

/** "19:30" from "19:30", "7:30 pm", "7pm" or "1930"; "" when it is no time. */
export function readTime(text: string): string {
	const typed = text.trim();
	const match = TIME_RE.exec(typed) ?? SHORT_TIME_RE.exec(typed);
	if (!match) {
		return "";
	}
	const [, hours = "", minutes, half] = match;
	// "7" alone could be anything, and "19:3" is not finished.
	if (minutes === undefined && !half) {
		return "";
	}
	let hour = Number(hours);
	const minute = Number(minutes ?? 0);
	if (half) {
		if (hour < 1 || hour > 12) {
			return "";
		}
		hour = (hour % 12) + (half.toLowerCase().startsWith("p") ? 12 : 0);
	}
	return hour < 24 && minute < 60 ? `${two(hour)}:${two(minute)}` : "";
}

/** "2026-12-12", or "" for a day that does not exist. */
function dayValue(year: number, month: number, day: number): string {
	const date = new Date(Date.UTC(year, month - 1, day));
	const real =
		year >= 1000 &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day;
	return real ? `${year}-${two(month)}-${two(day)}` : "";
}

/** 1 to 12 from "Dec", "Sept" or "December"; 0 for another word. */
function monthNumber(word: string): number {
	const text = word.toLowerCase();
	return MONTHS.findIndex((month) => month.startsWith(text)) + 1;
}

interface TypedDay {
	day: string;
	time?: string;
}

function readDay(
	text: string,
	monthFirst: boolean,
	thisYear: number
): TypedDay | null {
	const iso = ISO_RE.exec(text);
	if (iso) {
		return {
			day: dayValue(Number(iso[1]), Number(iso[2]), Number(iso[3])),
			time: iso[4],
		};
	}
	const named = DAY_FIRST_RE.exec(text);
	if (named) {
		const [, day, month = "", year, time] = named;
		return {
			day: dayValue(Number(year ?? thisYear), monthNumber(month), Number(day)),
			time,
		};
	}
	const american = MONTH_FIRST_RE.exec(text);
	if (american) {
		const [, month = "", day, year, time] = american;
		return {
			day: dayValue(Number(year ?? thisYear), monthNumber(month), Number(day)),
			time,
		};
	}
	const numbers = NUMBERS_RE.exec(text);
	if (!numbers) {
		return null;
	}
	const [, one, other, year = "", time] = numbers;
	const [first, second] = [Number(one), Number(other)];
	// "25/12" can only be a day first, whatever the browser's order is.
	const swap = monthFirst ? first <= 12 : second > 12;
	return {
		day: dayValue(
			year.length === 2 ? 2000 + Number(year) : Number(year),
			swap ? first : second,
			swap ? second : first
		),
		time,
	};
}

export interface DateReading {
	/** Used when only a day is typed in a field with a time. */
	defaultTime?: string;
	/** "1/2/2027" is 2 January, as in the United States. */
	monthFirst?: boolean;
	/** The year of a day typed without one. */
	thisYear?: number;
	withTime?: boolean;
}

/**
 * The value of a typed date: "2026-12-12", or "2026-12-12T19:30" with a
 * time. "" when it cannot be read.
 */
export function readDate(
	text: string,
	{
		defaultTime = "09:00",
		monthFirst = false,
		thisYear = new Date().getFullYear(),
		withTime = false,
	}: DateReading = {}
): string {
	const typed = text.trim().replace(WEEKDAY_RE, "");
	const found = readDay(typed, monthFirst, thisYear);
	if (!found?.day) {
		return "";
	}
	if (!withTime) {
		return found.time ? "" : found.day;
	}
	const time = found.time ? readTime(found.time) : defaultTime;
	return time ? `${found.day}T${time}` : "";
}

/** The day and the time of a value; "" for what it does not have. */
export function splitDate(value: string): { day: string; time: string } {
	const match = VALUE_RE.exec(value);
	return match
		? { day: value.slice(0, 10), time: match[4] ?? "" }
		: { day: "", time: "" };
}

/** "12 Dec 2026" or "12 Dec 2026, 19:30"; the value itself when unreadable. */
export function showDate(value: string): string {
	const match = VALUE_RE.exec(value);
	if (!match) {
		return value;
	}
	const [, year, month, day, time] = match;
	const name = MONTHS[Number(month) - 1];
	if (!name) {
		return value;
	}
	const short = name.slice(0, 3);
	const text = `${Number(day)} ${short[0]?.toUpperCase()}${short.slice(1)} ${year}`;
	return time ? `${text}, ${time}` : text;
}

/** The value of a day picked in the calendar, in the browser's own zone. */
export function dayKey(date: Date): string {
	return dayValue(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** The day of a value for the calendar; undefined when there is none. */
export function dayDate(value: string | undefined): Date | undefined {
	const match = VALUE_RE.exec(value ?? "");
	return match
		? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
		: undefined;
}

/** Whether this browser writes the month before the day. */
export function writesMonthFirst(): boolean {
	const parts = new Intl.DateTimeFormat().formatToParts(new Date());
	const at = (wanted: string) => parts.findIndex(({ type }) => type === wanted);
	return at("month") < at("day") && at("day") < at("year");
}

/** Every half hour of a day, and `also` at its place when it is another. */
export function timeChoices(also = ""): string[] {
	const times = Array.from(
		{ length: 48 },
		(_, at) => `${two(Math.floor(at / 2))}:${at % 2 === 0 ? "00" : "30"}`
	);
	return also && !times.includes(also) ? [...times, also].toSorted() : times;
}
