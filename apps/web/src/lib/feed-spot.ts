/**
 * Where the reader was in the feed, so coming Back to it lands on the same
 * row with the same rows loaded, as on X. It lives in memory for this tab
 * only: a reload, or a link to the feed rather than Back, starts it fresh
 * from the top.
 */
export interface FeedSpot {
	/**
	 * The row at the top of the view: its link, which of the links with that
	 * address it is, and how far below the top of the view it was. Back puts
	 * that row there again, even when rows above it changed height.
	 */
	anchor: FeedAnchor | null;
	/** The address of the feed, with its tab. */
	href: string;
	/** Marks the history entry the feed was on; Back returns to that entry. */
	id: string;
	/** What each part of the feed had loaded, by part. */
	parts: Record<string, unknown>;
	/** When the reader was last on it; an old spot is not brought back. */
	seenAt: number;
	/** How far down the page was scrolled, in pixels. */
	top: number;
}

export interface FeedAnchor {
	href: string;
	nth: number;
	offset: number;
}

/** After this long away the news has moved on: the feed starts fresh. */
const KEEP_MS = 30 * 60 * 1000;

/** The key of the mark in the history entry's state. */
const MARK = "feedSpot";

let spot: FeedSpot | null = null;

function here(): string {
	return `${window.location.pathname}${window.location.search}`;
}

/** The mark on the history entry the browser is on now, if any. */
function markHere(): unknown {
	const state: unknown = window.history.state;
	return state && typeof state === "object"
		? (state as Record<string, unknown>)[MARK]
		: undefined;
}

/**
 * Marks the history entry the feed is on. Back and Forward come back to the
 * same entry with its mark; a link to the feed makes a new entry without it.
 */
function markEntry(id: string) {
	if (markHere() === id) {
		return;
	}
	const state: unknown = window.history.state;
	const kept = state && typeof state === "object" ? state : {};
	window.history.replaceState({ ...kept, [MARK]: id }, "");
}

/**
 * The spot to bring back as the feed first renders: the one it left, when
 * the reader came Back to the same entry of the same feed in time. Else
 * null, and it starts fresh. It changes nothing, so it is safe to call twice.
 */
export function returnToFeed(): FeedSpot | null {
	if (typeof window === "undefined" || !spot) {
		return null;
	}
	if (
		markHere() === spot.id &&
		spot.href === here() &&
		Date.now() - spot.seenAt < KEEP_MS
	) {
		return spot;
	}
	return null;
}

/** The feed has shown: it goes on from `back`, or starts a new spot. */
export function arriveAtFeed(back: FeedSpot | null) {
	spot = back ?? {
		anchor: null,
		href: here(),
		id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
		parts: {},
		seenAt: Date.now(),
		top: 0,
	};
	markEntry(spot.id);
}

/** The feed changed tab: Back must come to this address and entry. */
export function keepFeedHref() {
	if (spot) {
		spot.href = here();
		markEntry(spot.id);
	}
}

/** What one part of the feed has loaded now. */
export function keepFeedPart(part: string, value: unknown) {
	if (spot) {
		spot.parts[part] = value;
		spot.seenAt = Date.now();
	}
}

/** How far down the reader is now, and the row at the top of the view. */
export function keepFeedTop(top: number, anchor: FeedAnchor | null) {
	if (spot) {
		spot.anchor = anchor;
		spot.top = top;
		spot.seenAt = Date.now();
	}
}

/** What `part` had loaded when the reader left, when they came back. */
export function feedPart<T>(
	back: FeedSpot | null,
	part: string
): T | undefined {
	return back?.parts[part] as T | undefined;
}
