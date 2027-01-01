"use client";

import { type RefObject, useEffect } from "react";
import { watchListEnd } from "@/src/lib/scroll-area";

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
		if (target && waiting) {
			return watchListEnd(target, loadMore);
		}
	}, [loadMore, sentinel, waiting]);
}
