/**
 * "Continue where you left off" in the home feed (#720): every number of its
 * rules, for the API and the web app, and the shapes they share.
 *
 * It keeps two places of a tab: where reading stopped, which the button goes
 * to, and the newest row seen, which the "You're all caught up" line stands
 * above.
 */

/**
 * The tabs it works in: the ones in time order. Recent lists posts newest
 * first and Following lists posts, tools, news and groups newest first.
 * Trending is ranked. So is For you: its picks are, and the posts under them
 * are the busiest ones (`postsSort` in the web app), not the newest. In a
 * ranked list nothing is "new since then", so neither keeps a place. In
 * Recent only posts count: the stories stand between them by number, not by
 * their time.
 */
export const READING_TABS = ["recent", "following"] as const;

export type ReadingTab = (typeof READING_TABS)[number];

/** A row is read once this share of it, or of the screen, was in view... */
export const READ_SHARE = 0.5;

/** ...for this long in a visible window. */
export const READ_MS = 1000;

/** The places move once this many rows were read in the visit. */
export const READ_ROWS_MIN = 3;

/** A visit ends after this long away. */
export const VISIT_GAP_MS = 30 * 60_000;

/** The button shows from this many new rows. */
export const CONTINUE_NEW_MIN = 5;

/** The button goes after this many screens of scrolling. */
export const CONTINUE_SCREENS = 1;

/**
 * The most rows loaded on the way. For a place further down the tab shows the
 * rows from there on, with "Show the posts in between" above them.
 */
export const CONTINUE_ROWS_MAX = 300;

/** How many days a place is kept. */
export const READING_KEEP_DAYS = 30;

export const READING_KEEP_MS = READING_KEEP_DAYS * 86_400_000;

/**
 * A row as it is kept. The time is the one the row stands at in the list, so
 * the place is still there when the row itself is gone.
 */
export interface ReadingMark {
	at: string;
	id: string;
}

/** The two places of one tab. They always move together. */
export interface ReadingMarks {
	newest: ReadingMark;
	stopped: ReadingMark;
}

/** What `PUT /api/feed/reading` takes. */
export interface ReadingInput extends ReadingMarks {
	/** How long ago it was read, in milliseconds: no clock has to be right. */
	ago: number;
	tab: ReadingTab;
}

/** What `/api/feed/reading` answers; null when nothing is kept. */
export interface ReadingAnswer {
	place: ReadingMarks | null;
}

/** What `GET /api/feed/reading/since` answers for the posts of Recent. */
export interface ReadingSince {
	/** Posts above the one to go to, at most CONTINUE_ROWS_MAX. */
	above: number;
	/** New posts by others, at most CONTINUE_NEW_MIN. */
	count: number;
	/** The first post still there at or below the place; null without one. */
	stopped: ReadingMark | null;
}
