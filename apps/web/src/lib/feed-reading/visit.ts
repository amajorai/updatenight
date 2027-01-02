import {
	CONTINUE_NEW_MIN,
	CONTINUE_ROWS_MAX,
	READ_ROWS_MIN,
	READ_SHARE,
	type ReadingMark,
	type ReadingMarks,
	VISIT_GAP_MS,
} from "@updatenight/types";

/**
 * One visit to a tab of the feed: what it offers, decided as it starts, and
 * what was read since. The numbers are in packages/types/src/feed-reading.ts.
 */
export interface Visit {
	/** The kept places as the visit started. */
	base: ReadingMarks | null;
	/** "Continue where you left off" shows. */
	button: boolean;
	/** The place is too far down to load every row on the way. */
	far: boolean;
	/** The newest row read. */
	high: ReadingMark | null;
	/** The first few rows read, to know that there were enough. */
	ids: string[];
	/** "You're all caught up" stands above the first row of this time. */
	line: ReadingMark | null;
	/** The lowest row read. */
	low: ReadingMark | null;
	/** When the reader was last on the tab. */
	seenAt: number;
}

export const timeOf = (mark: Pick<ReadingMark, "at">) => Date.parse(mark.at);

/** What the feed knows as a visit starts. */
export interface VisitStart {
	/** Rows above the kept place, when that is known. */
	above: number;
	base: ReadingMarks | null;
	/** Rows that came in since the newest one seen. */
	count: number;
	now: number;
	/** A row at or below the kept place is still there. */
	reachable: boolean;
}

export function startVisit({
	above,
	base,
	count,
	now,
	reachable,
}: VisitStart): Visit {
	return {
		base,
		button: base !== null && reachable && count >= CONTINUE_NEW_MIN,
		far: above >= CONTINUE_ROWS_MAX,
		high: null,
		ids: [],
		line: base && count > 0 ? base.newest : null,
		low: null,
		seenAt: now,
	};
}

/** The reader was away too long: coming back is a new visit. */
export function visitOver(visit: Pick<Visit, "seenAt">, now: number): boolean {
	return now - visit.seenAt >= VISIT_GAP_MS;
}

/** The visit after a row was read; the same one when that changes nothing. */
export function withRead(visit: Visit, { at, id }: ReadingMark): Visit {
	const mark = { at, id };
	const fresh = !visit.ids.includes(id) && visit.ids.length < READ_ROWS_MIN;
	const higher = !visit.high || timeOf(mark) > timeOf(visit.high);
	const lower = !visit.low || timeOf(mark) < timeOf(visit.low);
	if (!(fresh || higher || lower)) {
		return visit;
	}
	return {
		...visit,
		high: higher ? mark : visit.high,
		ids: fresh ? [...visit.ids, id] : visit.ids,
		low: lower ? mark : visit.low,
	};
}

/** The visit with the rows that were read before the kept place was known. */
export const withReads = (visit: Visit, marks: readonly ReadingMark[]): Visit =>
	marks.reduce(withRead, visit);

/**
 * The places to keep: none until enough rows were read. The newest one seen
 * never goes back up the list to an older row.
 */
export function visitMarks({
	base,
	high,
	ids,
	low,
}: Visit): ReadingMarks | null {
	if (ids.length < READ_ROWS_MIN || !(high && low)) {
		return null;
	}
	const newest =
		base && timeOf(base.newest) > timeOf(high) ? base.newest : high;
	return { newest, stopped: low };
}

/**
 * Enough of a row is in view to read it: half of the row, or half of the
 * screen for one that is taller. All in pixels.
 */
export function isInView({
	row,
	seen,
	view,
}: {
	row: number;
	seen: number;
	view: number;
}): boolean {
	return seen > 0 && seen >= Math.min(row, view) * READ_SHARE;
}
