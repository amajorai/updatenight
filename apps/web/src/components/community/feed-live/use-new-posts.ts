"use client";

import type { CommunityPost, PageResult } from "@updatenight/types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiGet } from "@/src/lib/api";
import {
	heldPosts,
	NEW_POSTS_POLL_MS,
	waitingPosts,
} from "@/src/lib/feed-live";

/**
 * Posts written since the feed loaded, held back instead of pushing the
 * rows someone is reading, as Threads and X do. While `enabled` and the page
 * is in view, the first page is fetched every NEW_POSTS_POLL_MS; a page that
 * comes back into view after longer than that checks at once.
 */
export function useNewPosts({
	enabled,
	path,
	shown,
}: {
	enabled: boolean;
	/** The first page of the feed, newest first. */
	path: string;
	/** The posts the feed shows now. */
	shown: CommunityPost[];
}) {
	const [held, setHeld] = useState<CommunityPost[]>([]);
	const shownNow = useRef(shown);

	useEffect(() => {
		shownNow.current = shown;
	}, [shown]);

	useEffect(() => {
		if (!enabled) {
			return;
		}
		let stopped = false;
		let checking = false;
		let last = Date.now();
		const check = async () => {
			if (checking || document.visibilityState !== "visible") {
				return;
			}
			checking = true;
			last = Date.now();
			try {
				const page = await apiGet<PageResult<CommunityPost>>(path);
				if (!stopped) {
					setHeld((current) =>
						heldPosts(shownNow.current, current, page.items)
					);
				}
			} catch {
				// A missed check is fine: the next one asks again.
			} finally {
				checking = false;
			}
		};
		const timer = setInterval(check, NEW_POSTS_POLL_MS);
		const onVisibility = () => {
			if (
				document.visibilityState === "visible" &&
				Date.now() - last >= NEW_POSTS_POLL_MS
			) {
				check();
			}
		};
		document.addEventListener("visibilitychange", onVisibility);
		return () => {
			stopped = true;
			clearInterval(timer);
			document.removeEventListener("visibilitychange", onVisibility);
			// Another sort, or none: what was held belongs to the old one.
			setHeld([]);
		};
	}, [enabled, path]);

	const waiting = useMemo(() => waitingPosts(shown, held), [shown, held]);
	const clear = useCallback(() => setHeld([]), []);

	return { clear, waiting };
}
