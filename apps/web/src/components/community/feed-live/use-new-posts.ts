"use client";

import type { CommunityPost, PageResult } from "@updatenight/types";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet } from "@/src/lib/api";
import {
	NEW_POSTS_LOAD,
	NEW_POSTS_POLL_MS,
	newestTime,
	newPostsSince,
	nextCheckIn,
} from "@/src/lib/feed-live";

export interface NewPostsAuthor {
	handle: string;
	name: string;
}

interface NewPostsAnswer {
	authors: NewPostsAuthor[];
	count: number;
	/** The server clock when it counted. */
	now: string;
}

/**
 * What tapping the pill brings: the new posts, or `restart` when there were
 * more than one load, so the feed starts again from the top instead of
 * leaving a gap.
 */
export type NewPostsLoad =
	| { items: CommunityPost[]; restart: false }
	| { restart: true };

const countPath = (since: string) =>
	`/api/community/feed/new?since=${encodeURIComponent(since)}`;
const loadPath = (since: string) =>
	`/api/community/feed?sort=recent&limit=${NEW_POSTS_LOAD}&since=${encodeURIComponent(since)}`;

/**
 * How many posts were written since the newest one the feed shows, as X and
 * Threads tell it: a cheap count every NEW_POSTS_POLL_MS while `enabled` and
 * the page is in view, never moving the rows someone is reading. Checks
 * pause while the tab is hidden and run at once when it comes back late.
 * With `fromNow` (For you, sorted by activity) or an empty feed, the first
 * answer only sets the clock, so the count starts when the tab opened.
 */
export function useNewPosts({
	enabled,
	fromNow,
	shown,
}: {
	enabled: boolean;
	fromNow: boolean;
	/** The posts the feed shows now. */
	shown: CommunityPost[];
}) {
	const [count, setCount] = useState(0);
	const [authors, setAuthors] = useState<NewPostsAuthor[]>([]);
	const shownNow = useRef(shown);
	// The server time the tab started counting at, when it counts from then.
	const floor = useRef<number | null>(null);
	// A new number each time the pill is cleared, so a check that was on its
	// way then cannot bring back the count of posts already shown.
	const round = useRef(0);

	useEffect(() => {
		shownNow.current = shown;
	}, [shown]);

	const clear = useCallback(() => {
		round.current++;
		setCount(0);
		setAuthors([]);
	}, []);

	useEffect(() => {
		if (!enabled) {
			return;
		}
		let stopped = false;
		let checking = false;
		let failures = 0;
		let last = 0;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let started = !fromNow && shownNow.current.length > 0;
		floor.current = null;

		const schedule = (wait: number) => {
			clearTimeout(timer);
			timer = setTimeout(check, wait);
		};
		async function check() {
			if (stopped || checking || document.visibilityState !== "visible") {
				return;
			}
			const since =
				newPostsSince(shownNow.current, floor.current) ??
				new Date().toISOString();
			checking = true;
			last = Date.now();
			const asked = round.current;
			try {
				const answer = await apiGet<NewPostsAnswer>(countPath(since));
				if (stopped || asked !== round.current) {
					return;
				}
				failures = 0;
				if (started) {
					setCount(answer.count);
					setAuthors(answer.authors);
				} else {
					floor.current = Date.parse(answer.now);
					started = true;
				}
			} catch {
				// Missed checks wait longer each time, so a busy API gets room.
				failures++;
			} finally {
				checking = false;
				if (!stopped) {
					schedule(nextCheckIn(failures));
				}
			}
		}
		const onVisibility = () => {
			if (document.visibilityState === "visible") {
				schedule(Math.max(0, last + nextCheckIn(failures) - Date.now()));
			} else {
				clearTimeout(timer);
			}
		};

		schedule(started ? NEW_POSTS_POLL_MS : 0);
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			stopped = true;
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", onVisibility);
			// Another tab, or none: what was counted belongs to the old one.
			clear();
		};
	}, [clear, enabled, fromNow]);

	/** Fetches the posts the pill counts, and the pill goes. */
	const load = useCallback(async (): Promise<NewPostsLoad | null> => {
		const since = newPostsSince(shownNow.current, floor.current);
		if (!since) {
			return null;
		}
		const page = await apiGet<PageResult<CommunityPost>>(loadPath(since));
		// What was loaded is never counted again, even when For you, sorted
		// by activity, starts over without some of it on its first page.
		const newest = newestTime(page.items);
		if (Number.isFinite(newest)) {
			floor.current = Math.max(floor.current ?? newest, newest);
		}
		clear();
		return page.total > page.items.length
			? { restart: true }
			: { items: page.items, restart: false };
	}, [clear]);

	return { authors, clear, count, load };
}
