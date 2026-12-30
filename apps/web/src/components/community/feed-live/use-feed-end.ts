"use client";

import { type RefObject, useEffect } from "react";
import { nearsEnd, scrollArea, viewTopOf } from "@/src/lib/scroll-area";

/** Start loading the next page this far before the end of the feed. */
const PRELOAD_MARGIN = "1200px 0px";

/** Loads the next page as the end of the feed comes near, while `waiting`. */
export function useFeedEnd({
	loadMore,
	sentinel,
	waiting,
}: {
	loadMore: () => void;
	sentinel: RefObject<HTMLDivElement | null>;
	/** There is more, nothing is on its way and nothing failed. */
	waiting: boolean;
}) {
	useEffect(() => {
		const target = sentinel.current;
		if (!(target && waiting)) {
			return;
		}
		// The page scrolls inside its own area, not the window. Watching from
		// that area lets the margin start the next page early.
		const root = scrollArea(target);
		const observer = new IntersectionObserver(
			(entries) => {
				const top = viewTopOf(root);
				if (entries.some((entry) => nearsEnd(entry, top))) {
					loadMore();
				}
			},
			{ root, rootMargin: PRELOAD_MARGIN }
		);
		observer.observe(target);
		return () => observer.disconnect();
	}, [loadMore, sentinel, waiting]);
}
