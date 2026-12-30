import type {
	CommunityPost,
	ProfileReply,
	ShowcaseProject,
} from "@updatenight/types";

/**
 * The rows of one tab of a person's page: the ones the page came with, and
 * the older ones that "Show more" added under them.
 */

export type PersonRow = CommunityPost | ProfileReply | ShowcaseProject;

/** The lists of the API that have more than the page shows at first. */
export type PersonList = "articles" | "posts" | "projects" | "replies";

/** The API's answer to "Show more". */
export interface OlderRows<T> {
	items: T[];
	more: boolean;
}

export interface PersonRows<T> {
	/** The rows the page came with, newest first. */
	first: T[];
	/** Whether there are rows after the last one here. */
	more: boolean;
	/** The rows added under them. */
	older: T[];
}

interface Mark {
	createdAt: string;
	/** The owner's own post that waits for review. */
	held?: unknown;
	id: string;
}

function markOf(row: PersonRow): Mark {
	return "reply" in row ? row.reply : row;
}

/** What tells a row from every other one of its list. */
export function rowId(row: PersonRow): string {
	return markOf(row).id;
}

function timeOf(row: PersonRow): number {
	return new Date(markOf(row).createdAt).getTime();
}

/** The order of the API: newest first, and the id settles a tie. */
function newestFirst(a: PersonRow, b: PersonRow): number {
	return timeOf(b) - timeOf(a) || rowId(b).localeCompare(rowId(a));
}

/** The rows of `rows` that are not in `known`. */
function without<T extends PersonRow>(rows: T[], known: T[]): T[] {
	const ids = new Set(known.map(rowId));
	return rows.filter((row) => !ids.has(rowId(row)));
}

/**
 * The published rows. The held ones all come with the page, however old they
 * are, so they never say how far the list goes.
 */
function published<T extends PersonRow>(rows: T[]): T[] {
	return rows.filter((row) => !markOf(row).held);
}

/** The list as the page came with it; `total` is the count on its tab. */
export function firstRows<T extends PersonRow>(
	first: T[],
	total: number
): PersonRows<T> {
	return { first, more: total > first.length, older: [] };
}

/** Every row to show, newest first. */
export function allRows<T extends PersonRow>({
	first,
	older,
}: PersonRows<T>): T[] {
	return older.length > 0
		? [...first, ...without(older, first)].sort(newestFirst)
		: first;
}

/** Where the next read starts: after the oldest published row. */
export function rowsCursor<T extends PersonRow>(
	rows: PersonRows<T>
): string | null {
	const last = published(allRows(rows)).at(-1);
	return last ? `${timeOf(last)}_${rowId(last)}` : null;
}

/**
 * The list with the answer to "Show more" for the rows after `cursor`. An
 * answer for a list that has another end by now would leave a hole, so it is
 * left out.
 */
export function withOlderRows<T extends PersonRow>(
	rows: PersonRows<T>,
	cursor: string | null,
	{ items, more }: OlderRows<T>
): PersonRows<T> {
	if (rowsCursor(rows) !== cursor) {
		return rows;
	}
	return { ...rows, more, older: [...rows.older, ...items] };
}

/**
 * The list after the page was read again. What was added with "Show more"
 * stays under the new first rows, together with the rows those pushed out.
 * The list starts over when so much is new that rows between the two are
 * missing, and when the new first rows are all there is.
 */
export function withFirstRows<T extends PersonRow>(
	rows: PersonRows<T>,
	first: T[],
	total: number
): PersonRows<T> {
	const start = firstRows(first, total);
	const before = published(allRows(rows));
	const newest = before[0];
	const end = published(first).at(-1);
	if (!(start.more && rows.older.length > 0 && newest && end)) {
		return start;
	}
	const hole = newestFirst(end, newest) < 0;
	const older = without(before, first).filter(
		(row) => newestFirst(row, end) > 0
	);
	return hole || older.length === 0 ? start : { first, more: rows.more, older };
}

/** The address of the rows after `cursor`. */
export function olderRowsPath(
	handle: string,
	list: PersonList,
	cursor: string | null
): string {
	const path = `/api/community/people/${encodeURIComponent(handle)}/${list}`;
	return cursor ? `${path}?after=${cursor}` : path;
}
