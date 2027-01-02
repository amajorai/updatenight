import { CONTINUE_ROWS_MAX, type ReadingMark } from "@updatenight/types";
import {
	type MixedItem,
	mixedKey,
} from "@/src/components/community/mixed-items";
import { isOwnHandle } from "@/src/lib/own-handle";
import { timeOf } from "./visit";

/** A row of a tab in time order, top first. */
export interface RowMark extends ReadingMark {
	key: string;
	/** An own post or a sponsored row: never read, never new, never the place. */
	skip: boolean;
}

/** The time a row stands at: a group stands at its newest one. */
function markOf(
	item: MixedItem,
	own: string | null
): { at?: string; id: string; skip: boolean } {
	switch (item.kind) {
		case "entry":
			return { at: item.at, id: item.entry._id, skip: item.entry.sponsored };
		case "group":
			return { at: item.at, id: item.id, skip: false };
		case "news":
			return { at: item.story.postedAt, id: item.story._id, skip: false };
		default:
			return {
				at: item.post.createdAt,
				id: item.post.id,
				skip: isOwnHandle(own, item.post.author.handle),
			};
	}
}

export function itemMarks(
	items: readonly MixedItem[],
	own: string | null
): RowMark[] {
	return items.flatMap((item) => {
		const { at, id, skip } = markOf(item, own);
		return at ? [{ at, id, key: mixedKey(item), skip }] : [];
	});
}

/** How many rows by others came in after the newest one seen. */
export function countNew(
	rows: readonly RowMark[],
	newest: ReadingMark
): number {
	const seen = timeOf(newest);
	return rows.filter((row) => !row.skip && timeOf(row) > seen).length;
}

/**
 * The row to go back to: the first one at or below the kept time. The row
 * itself may be gone, or stand higher again.
 */
export function rowToReach(
	rows: readonly RowMark[],
	stopped: ReadingMark
): RowMark | null {
	const time = timeOf(stopped);
	return rows.find((row) => !row.skip && timeOf(row) <= time) ?? null;
}

/**
 * The row the "You're all caught up" line stands above: the first one that
 * is not newer than the newest seen, with a new row by others above it.
 * `newAbove` when such a row stands in an earlier list.
 */
export function lineRow(
	rows: readonly RowMark[],
	line: ReadingMark | null,
	newAbove = false
): RowMark | null {
	if (!line) {
		return null;
	}
	const time = timeOf(line);
	let above = newAbove;
	for (const row of rows) {
		if (timeOf(row) <= time) {
			return above ? row : null;
		}
		above ||= !row.skip;
	}
	return null;
}

/** What to do next on the way to the kept place. */
export type JumpStep =
	| { kind: "far" | "load" | "lost" | "wait" }
	| { kind: "land"; row: RowMark };

/**
 * The next step: land when the row is loaded, else load the rows between.
 * A place further down than the most rows to load is opened on its own.
 */
export function jumpStep({
	done,
	far,
	rows,
	status,
	stopped,
}: {
	/** No page comes after these rows. */
	done: boolean;
	/** The server counted too many rows above the place. */
	far: boolean;
	rows: readonly RowMark[];
	status: "error" | "idle" | "loading";
	stopped: ReadingMark;
}): JumpStep {
	const row = rowToReach(rows, stopped);
	if (row) {
		return { kind: "land", row };
	}
	if (status === "loading") {
		return { kind: "wait" };
	}
	if (status === "error") {
		return { kind: "lost" };
	}
	if (done) {
		// Everything that old is gone: the oldest row there is comes nearest.
		const last = rows.findLast(({ skip }) => !skip);
		return last ? { kind: "land", row: last } : { kind: "lost" };
	}
	return { kind: far || rows.length >= CONTINUE_ROWS_MAX ? "far" : "load" };
}

/**
 * The rows of the first list that the second one, which starts at the kept
 * place, shows already. Null while the gap between the two is open.
 */
export function rowsBelow(
	head: readonly RowMark[],
	tail: readonly RowMark[]
): ReadonlySet<string> | null {
	const [first] = tail;
	if (!first) {
		return null;
	}
	const time = timeOf(first);
	const below = head.filter((row) => timeOf(row) <= time);
	return below.length > 0 ? new Set(below.map((row) => row.key)) : null;
}
