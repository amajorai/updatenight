"use client";

import type { ReplySort } from "@updatenight/types";
import { useSyncExternalStore } from "react";
import { sortedHref, sortOfSearch } from "./thread-model";

/** Sent when the sort in the address changes without a page load. */
const SORT_EVENT = "un:reply-sort";

function subscribe(listener: () => void) {
	window.addEventListener("popstate", listener);
	window.addEventListener(SORT_EVENT, listener);
	return () => {
		window.removeEventListener("popstate", listener);
		window.removeEventListener(SORT_EVENT, listener);
	};
}

function current(): ReplySort {
	return sortOfSearch(window.location.search);
}

/**
 * The order of a thread's replies, kept in the address (`?sort=newest`), so
 * Back, Forward, a reload and a shared link keep it. `initial` is the order
 * the server drew the page in.
 */
export function useReplySort(
	initial: ReplySort
): [ReplySort, (sort: ReplySort) => void] {
	const sort = useSyncExternalStore(subscribe, current, () => initial);
	function choose(next: ReplySort) {
		if (next === current()) {
			return;
		}
		const href = sortedHref(
			`${window.location.pathname}${window.location.hash}`,
			next
		);
		const other = new URLSearchParams(window.location.search);
		other.delete("sort");
		const rest = other.toString();
		const [path = "", hash] = href.split("#");
		const joined = rest
			? `${path}${path.includes("?") ? "&" : "?"}${rest}`
			: path;
		window.history.pushState(null, "", hash ? `${joined}#${hash}` : joined);
		window.dispatchEvent(new Event(SORT_EVENT));
	}
	return [sort, choose];
}
