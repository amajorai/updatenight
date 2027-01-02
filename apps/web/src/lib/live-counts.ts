import type { ReactionCount } from "@updatenight/types";
import { useCallback } from "react";
import { apiGet } from "@/src/lib/api";
import {
	itemReactionOf,
	itemTouchedAt,
	syncItemReaction,
} from "@/src/lib/item-reactions";
import {
	postLikes,
	postReactions,
	postReplyCounts,
	reactionCounts,
} from "@/src/lib/live-state";

// The like, reply and reaction counts of the rows on screen, kept fresh while
// someone reads: one small request for all of them when a row comes into view
// and every LIVE_COUNTS_POLL_MS after that. It stops while the tab is hidden.

/** How often the counts on screen are asked for again. */
export const LIVE_COUNTS_POLL_MS = 15_000;

/** The longest wait between checks after failed ones (a 429 or a blip). */
const MAX_WAIT_MS = 5 * 60_000;

/** A row asked about less than this ago is fresh: scrolling back is free. */
const FRESH_MS = 5000;

/** Rows that come on screen together share one request. */
const GATHER_MS = 120;

/** The least time between two requests, however fast someone scrolls. */
const GAP_MS = 800;

/**
 * An answer asked for this soon after the viewer's own like, reply or press is
 * left out: the server may still count from before it (it reuses its counts
 * for 5 seconds), and the number must not go back and forth.
 */
const OWN_CHANGE_MS = 10_000;

/** As many rows as the API answers about in one request. */
const BATCH = 60;

const POST = "post:";

interface Counts {
	likeCount: number;
	/** Only for a post whose author has reactions on. */
	reactions?: ReactionCount[];
	replyCount: number;
}

/** The rows on screen, by key, with how many copies of each there are. */
const onScreen = new Map<string, number>();
const askedAt = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | null = null;
let timerAt = 0;
let lastAsk = 0;
let asking = false;
let failures = 0;
let listening = false;

const awake = () =>
	typeof document === "undefined" || document.visibilityState === "visible";

function stopTimer() {
	if (timer) {
		clearTimeout(timer);
		timer = null;
	}
}

/** Checks in `wait` ms, or sooner when a check is already due before that. */
function checkIn(wait: number) {
	const at = Date.now() + wait;
	if (timer && timerAt <= at) {
		return;
	}
	stopTimer();
	timerAt = at;
	timer = setTimeout(check, wait);
}

function staleRows(now: number): string[] {
	return [...onScreen.keys()].filter(
		(key) => now - (askedAt.get(key) ?? 0) >= FRESH_MS
	);
}

/** Whether the viewer changed the row too close to the request, or after it. */
function changedHere(touched: number | undefined, asked: number): boolean {
	return touched !== undefined && asked - touched < OWN_CHANGE_MS;
}

function syncReplies(id: string, replyCount: number, asked: number) {
	if (
		!changedHere(postReplyCounts.touchedAt(id), asked) &&
		postReplyCounts.get(id) !== replyCount
	) {
		postReplyCounts.sync(id, replyCount);
	}
}

/** Whether two counts of a post's reactions show the same. */
function sameReactions(
	a: readonly ReactionCount[] | null | undefined,
	b: readonly ReactionCount[]
): boolean {
	return (
		a?.length === b.length &&
		b.every(({ count, emoji }, at) => {
			const other = a[at];
			return other?.emoji === emoji && other.count === count;
		})
	);
}

function syncReactions(
	id: string,
	reactions: ReactionCount[] | undefined,
	asked: number
) {
	if (
		reactions &&
		!changedHere(postReactions.touchedAt(id), asked) &&
		!sameReactions(reactionCounts.get(id), reactions)
	) {
		reactionCounts.sync(id, reactions);
	}
}

function syncPost(id: string, counts: Counts, asked: number) {
	const live = postLikes.get(id);
	if (
		!changedHere(postLikes.touchedAt(id), asked) &&
		live?.likeCount !== counts.likeCount
	) {
		postLikes.sync(id, { ...live, likeCount: counts.likeCount });
	}
	syncReactions(id, counts.reactions, asked);
	syncReplies(id, counts.replyCount, asked);
}

function syncItem(key: string, counts: Counts, asked: number) {
	const known = itemReactionOf(key);
	// Until its first counts are in, the row has no number to roll from.
	if (!known) {
		return;
	}
	if (
		!changedHere(itemTouchedAt(key), asked) &&
		known.likeCount !== counts.likeCount
	) {
		syncItemReaction(key, { ...known, likeCount: counts.likeCount });
	}
	syncReplies(key, counts.replyCount, asked);
}

/** Puts one answer in place, for every copy of each row. */
export function applyLiveCounts(items: Record<string, Counts>, asked: number) {
	for (const [key, counts] of Object.entries(items)) {
		if (key.startsWith(POST)) {
			syncPost(key.slice(POST.length), counts, asked);
		} else {
			syncItem(key, counts, asked);
		}
	}
}

async function ask(keys: string[], now: number) {
	asking = true;
	lastAsk = now;
	for (const key of keys) {
		askedAt.set(key, now);
	}
	try {
		const answer = await apiGet<{ items: Record<string, Counts> }>(
			`/api/community/live-counts?ids=${encodeURIComponent(keys.join(","))}`
		);
		failures = 0;
		applyLiveCounts(answer.items, now);
	} catch {
		// Missed checks wait longer each time, so a busy API gets room.
		failures++;
	} finally {
		asking = false;
	}
}

function nextWait(): number {
	if (failures > 0) {
		return Math.min(LIVE_COUNTS_POLL_MS * 2 ** failures, MAX_WAIT_MS);
	}
	// Rows that came on screen during the request do not wait a whole round.
	return staleRows(Date.now()).length > 0 ? GAP_MS : LIVE_COUNTS_POLL_MS;
}

async function check() {
	timer = null;
	if (asking || !awake() || onScreen.size === 0) {
		return;
	}
	const now = Date.now();
	const keys = staleRows(now).slice(0, BATCH);
	if (keys.length > 0) {
		await ask(keys, now);
	}
	if (awake() && onScreen.size > 0) {
		checkIn(nextWait());
	}
}

function onVisibility() {
	if (!awake()) {
		stopTimer();
	} else if (onScreen.size > 0) {
		checkIn(failures > 0 ? nextWait() : GATHER_MS);
	}
}

/** A row came on screen: its counts are asked for, unless they are fresh. */
export function rowShown(key: string) {
	onScreen.set(key, (onScreen.get(key) ?? 0) + 1);
	if (!listening && typeof document !== "undefined") {
		listening = true;
		document.addEventListener("visibilitychange", onVisibility);
	}
	if (!awake() || asking) {
		return;
	}
	const now = Date.now();
	const fresh = now - (askedAt.get(key) ?? 0) < FRESH_MS;
	if (fresh || failures > 0) {
		// The round that is already waiting takes it along.
		checkIn(nextWait());
		return;
	}
	checkIn(Math.max(GATHER_MS, lastAsk + GAP_MS - now));
}

/** A row left the screen. With none left, the checks stop. */
export function rowHidden(key: string) {
	const left = (onScreen.get(key) ?? 0) - 1;
	if (left > 0) {
		onScreen.set(key, left);
		return;
	}
	onScreen.delete(key);
	if (onScreen.size === 0) {
		stopTimer();
	}
}

/**
 * Keeps the counts of one row live while its buttons are on screen: give the
 * returned ref to the line with the heart and the bubble. `key` is
 * "post:<id>", "news:<id>" or "entry:<id>".
 */
export function useCountsOnScreen(key: string) {
	return useCallback(
		(element: Element | null) => {
			if (!element || typeof IntersectionObserver === "undefined") {
				return;
			}
			let shown = false;
			const show = (next: boolean) => {
				if (next !== shown) {
					shown = next;
					(next ? rowShown : rowHidden)(key);
				}
			};
			const observer = new IntersectionObserver((entries) => {
				show(entries.at(-1)?.isIntersecting ?? false);
			});
			observer.observe(element);
			return () => {
				observer.disconnect();
				show(false);
			};
		},
		[key]
	);
}

/** Forgets every row; for tests. */
export function resetLiveCounts() {
	stopTimer();
	onScreen.clear();
	askedAt.clear();
	lastAsk = 0;
	asking = false;
	failures = 0;
}
