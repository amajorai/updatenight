import {
	READING_KEEP_MS,
	type ReadingMark,
	type ReadingMarks,
	type ReadingTab,
} from "@updatenight/types";
import { type Visit, visitOver } from "./visit";

/**
 * What this browser keeps of the reading places: the places of a visitor,
 * and the visit going on in each tab, so a reload or Back goes on with it.
 */

export const READING_KEY = "un_feed_reading_v1";

/** The reader who is not signed in. */
export const GUEST = "guest";

export interface KeptPlace extends ReadingMarks {
	readAt: number;
}

interface Kept {
	places: Record<string, KeptPlace>;
	visits: Record<string, Visit>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null;

const isMark = (value: unknown): value is ReadingMark =>
	isObject(value) &&
	typeof value.id === "string" &&
	typeof value.at === "string" &&
	!Number.isNaN(Date.parse(value.at));

const isMarks = (value: unknown): value is ReadingMarks =>
	isObject(value) && isMark(value.newest) && isMark(value.stopped);

const isPlace = (value: unknown): value is KeptPlace =>
	isMarks(value) && typeof (value as KeptPlace).readAt === "number";

const isMarkOrNull = (value: unknown) => value === null || isMark(value);

const isVisit = (value: unknown): value is Visit =>
	isObject(value) &&
	(value.base === null || isMarks(value.base)) &&
	typeof value.button === "boolean" &&
	typeof value.far === "boolean" &&
	Array.isArray(value.ids) &&
	typeof value.seenAt === "number" &&
	[value.high, value.line, value.low].every(isMarkOrNull);

function only<T>(
	value: unknown,
	keep: (item: unknown) => item is T
): Record<string, T> {
	return isObject(value)
		? Object.fromEntries(
				Object.entries(value).filter((pair): pair is [string, T] =>
					keep(pair[1])
				)
			)
		: {};
}

/** What is kept and not too old; nothing for what cannot be read. */
export function parseKept(raw: string | null, now: number): Kept {
	let value: unknown = null;
	try {
		value = JSON.parse(raw ?? "null");
	} catch {
		// Written by something else: start with nothing.
	}
	const { places, visits } = isObject(value) ? value : {};
	return {
		places: only(
			places,
			(item): item is KeptPlace =>
				isPlace(item) && now - item.readAt < READING_KEEP_MS
		),
		visits: only(
			visits,
			(item): item is Visit => isVisit(item) && !visitOver(item, now)
		),
	};
}

function read(): Kept {
	let raw: string | null = null;
	try {
		raw = window.localStorage.getItem(READING_KEY);
	} catch {
		// Storage is off: every visit is the first.
	}
	return parseKept(raw, Date.now());
}

function change(edit: (kept: Kept) => void) {
	const kept = read();
	edit(kept);
	try {
		window.localStorage.setItem(READING_KEY, JSON.stringify(kept));
	} catch {
		// Storage is off or full: this visit goes on without it.
	}
}

export const guestPlace = (tab: ReadingTab): KeptPlace | null =>
	read().places[tab] ?? null;

export function keepGuestPlace(tab: ReadingTab, place: KeptPlace) {
	change((kept) => {
		kept.places[tab] = place;
	});
}

export function forgetGuestPlace(tab: ReadingTab) {
	change((kept) => {
		delete kept.places[tab];
	});
}

const visitKey = (who: string, tab: ReadingTab) => `${who}|${tab}`;

/** The visit that is still going on, if any. */
export const keptVisit = (who: string, tab: ReadingTab): Visit | null =>
	read().visits[visitKey(who, tab)] ?? null;

export function keepVisit(who: string, tab: ReadingTab, visit: Visit) {
	change((kept) => {
		kept.visits[visitKey(who, tab)] = visit;
	});
}
