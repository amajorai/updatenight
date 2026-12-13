/**
 * The arithmetic of the newsletter numbers: local days, the running count
 * of readers, rates and the CSV cells of the export. Pure, so every rule is
 * tested without a database (stats.ts reads the rows).
 */
import type {
	SubscriberGrowthPoint,
	SubscriberSource,
} from "@updatenight/types/newsletter";
import { SUBSCRIBER_SOURCES } from "@updatenight/types/newsletter";
import { localParts, zonedTime } from "./schedule.ts";

/** How many local days the subscriber chart covers, today included. */
export const GROWTH_DAYS = 90;

/** The statuses of a reader that once was on the list and left it. */
export const LEFT_STATUSES = ["unsubscribed", "bounced", "complained"] as const;

interface LocalDay {
	day: number;
	month: number;
	year: number;
}

function twoDigits(value: number): string {
	return String(value).padStart(2, "0");
}

function keyOf(local: LocalDay): string {
	return `${local.year}-${twoDigits(local.month)}-${twoDigits(local.day)}`;
}

/** The local day of an instant in a time zone, "2026-12-05". */
export function localDayKey(at: Date, zone: string): string {
	return keyOf(localParts(at, zone));
}

/**
 * The last `count` local days up to and including the day of `now`, oldest
 * first. Calendar arithmetic runs on UTC dates, so a clock change in the
 * zone never skips or repeats a day.
 */
export function recentDayKeys(
	now: Date,
	zone: string,
	count: number
): string[] {
	const today = localParts(now, zone);
	const keys: string[] = [];
	for (let back = count - 1; back >= 0; back--) {
		const day = new Date(
			Date.UTC(today.year, today.month - 1, today.day - back)
		);
		keys.push(
			keyOf({
				year: day.getUTCFullYear(),
				month: day.getUTCMonth() + 1,
				day: day.getUTCDate(),
			})
		);
	}
	return keys;
}

const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The instant a local day starts in a time zone. */
export function startOfLocalDay(dayKey: string, zone: string): Date {
	const match = DAY_KEY_RE.exec(dayKey);
	if (!match) {
		throw new Error(`Not a day key: ${dayKey}`);
	}
	return zonedTime(
		{
			year: Number(match[1]),
			month: Number(match[2]),
			day: Number(match[3]),
			hour: 0,
		},
		zone
	);
}

/**
 * One point per day: who joined, who left, and the readers at the end of
 * the day, counted on from the readers there were before the first day.
 * Days without a row count zero.
 */
export function growthSeries(
	days: readonly string[],
	activeBefore: number,
	joinedByDay: ReadonlyMap<string, number>,
	leftByDay: ReadonlyMap<string, number>
): SubscriberGrowthPoint[] {
	let active = activeBefore;
	return days.map((day) => {
		const joined = joinedByDay.get(day) ?? 0;
		const left = leftByDay.get(day) ?? 0;
		active += joined - left;
		return { day, joined, left, active };
	});
}

/** Rows of a `$group` by a string key into a map of counts. */
export function countMap(
	rows: readonly { _id: unknown; count: number }[]
): Map<string, number> {
	const counts = new Map<string, number>();
	for (const row of rows) {
		if (typeof row._id === "string") {
			counts.set(row._id, (counts.get(row._id) ?? 0) + row.count);
		}
	}
	return counts;
}

/** Every source with its count, zero for a source nobody came from. */
export function sourceCounts(
	rows: readonly { _id: unknown; count: number }[]
): Record<SubscriberSource, number> {
	const counts = countMap(rows);
	const out = {} as Record<SubscriberSource, number>;
	for (const source of SUBSCRIBER_SOURCES) {
		out[source] = counts.get(source) ?? 0;
	}
	return out;
}

/** `part` of `whole` from 0 to 1, or null when there is nothing to divide. */
export function rate(part: number, whole: number): number | null {
	if (!(whole > 0)) {
		return null;
	}
	return Math.min(1, Math.max(0, part / whole));
}

/** The largest page size a subscriber list answers with. */
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 50;
/** Deep pages are never needed in an admin list and cost a long skip. */
export const MAX_PAGE = 10_000;

/** A page and size inside the limits, and how many rows to skip. */
export function pageWindow(
	page: number | undefined,
	pageSize: number | undefined
): { page: number; pageSize: number; skip: number } {
	const size = Math.min(
		MAX_PAGE_SIZE,
		Math.max(1, Math.trunc(pageSize ?? DEFAULT_PAGE_SIZE) || DEFAULT_PAGE_SIZE)
	);
	const current = Math.min(MAX_PAGE, Math.max(1, Math.trunc(page ?? 1) || 1));
	return { page: current, pageSize: size, skip: (current - 1) * size };
}

const REGEX_SPECIALS_RE = /[.*+?^${}()|[\]\\/-]/g;

/** Text with every regular expression character escaped. */
export function escapeRegex(text: string): string {
	return text.replace(REGEX_SPECIALS_RE, "\\$&");
}

/** The longest search an admin can type; an address is at most 254. */
export const MAX_SEARCH_LENGTH = 254;

/**
 * The address filter of a search, or null for an empty one. Text with an
 * @ is the start of an address, so it is matched from the start (which the
 * email index can serve); a shorter fragment such as a domain is found
 * anywhere in the address. The text is always escaped: a search is never a
 * pattern of its own.
 */
export function addressPattern(query: string | undefined): RegExp | null {
	const text = (query ?? "").trim().toLowerCase().slice(0, MAX_SEARCH_LENGTH);
	if (!text) {
		return null;
	}
	const escaped = escapeRegex(text);
	return new RegExp(text.includes("@") ? `^${escaped}` : escaped);
}

/** First characters that make a spreadsheet run a cell as a formula. */
const FORMULA_START_RE = /^[=+\-@\t\r]/;
const NEEDS_QUOTES_RE = /[",\r\n]|^\s|\s$/;
const QUOTE_RE = /"/g;

/**
 * One CSV cell. A cell that a spreadsheet would read as a formula gets a
 * leading ' so opening the export never runs it; a cell with a comma, a
 * quote, a line break or edge spaces is quoted.
 */
export function csvCell(value: string | number | boolean | null): string {
	if (value === null) {
		return "";
	}
	let text = String(value);
	if (FORMULA_START_RE.test(text)) {
		text = `'${text}`;
	}
	return NEEDS_QUOTES_RE.test(text)
		? `"${text.replace(QUOTE_RE, '""')}"`
		: text;
}

/** One CSV line with its CRLF ending (RFC 4180). */
export function csvLine(
	cells: readonly (string | number | boolean | null)[]
): string {
	return `${cells.map(csvCell).join(",")}\r\n`;
}

/** An ISO time, or an empty cell for no date. */
export function isoOrNull(value: Date | null | undefined): string | null {
	return value instanceof Date && !Number.isNaN(value.getTime())
		? value.toISOString()
		: null;
}
