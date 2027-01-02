import type { ReactionCount } from "@updatenight/types";

/** The counts of one row. */
export interface LiveCounts {
	likeCount: number;
	/** Only for a post whose author has reactions on. */
	reactions?: ReactionCount[];
	replyCount: number;
}

/**
 * How long a row's counts are reused. Every reader with the row on screen
 * asks about it, so a busy row reaches the database once in this time.
 */
export const LIVE_COUNTS_CACHE_MS = 5000;

/** Rows kept at most, so odd ids cannot grow the cache. */
const CACHE_ROWS = 5000;

const cache = new Map<string, { at: number; counts: LiveCounts | null }>();

let changes = 0;

/** Empties the cache; for tests. */
export function clearLiveCountsCache() {
	cache.clear();
}

/** A row's counts, null for a row that is gone, undefined when not kept. */
export function keptCounts(key: string): LiveCounts | null | undefined {
	const kept = cache.get(key);
	return kept && Date.now() - kept.at < LIVE_COUNTS_CACHE_MS
		? kept.counts
		: undefined;
}

/**
 * Call it before the database is read, and the answer with what was read. A
 * like that came in between is not in those counts, so they are not kept.
 */
export function countsKeeper(): (
	rows: [key: string, counts: LiveCounts | null][]
) => void {
	const at = Date.now();
	const before = changes;
	return (rows) => {
		if (changes !== before) {
			return;
		}
		if (cache.size + rows.length > CACHE_ROWS) {
			cache.clear();
		}
		for (const [key, counts] of rows) {
			cache.set(key, { at, counts });
		}
	};
}

/**
 * Someone liked, answered or reacted to this row ("post:<id>", "news:<id>"). Its next
 * reader gets the new count: whoever loads the page again right after a like
 * would else see the count from before it.
 */
export function forgetLiveCounts(key: string) {
	changes += 1;
	cache.delete(key);
}
