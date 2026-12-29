/**
 * One row of the home feed: who on the left, what they say on the right.
 * Rows have no frame and no rule between them; the space does that. In a file
 * of their own, so the loading rows do not pull in the real ones.
 */
export const FEED_ROW = "relative flex gap-3 rounded-2xl px-4 py-4 sm:px-5";

/** The first line of a row: a name, then quieter facts after it. */
export const FEED_ROW_HEAD =
	"flex min-w-0 items-center gap-1.5 text-[15px] leading-5";
