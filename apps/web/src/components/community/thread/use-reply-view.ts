"use client";

import { useSyncExternalStore } from "react";
import {
	type ReplyView,
	replyViewHref,
	replyViewOfSearch,
} from "./thread-model";

/** Sent when the view in the address changes without a page load. */
const VIEW_EVENT = "un:reply-view";

function subscribe(listener: () => void) {
	window.addEventListener("popstate", listener);
	window.addEventListener(VIEW_EVENT, listener);
	return () => {
		window.removeEventListener("popstate", listener);
		window.removeEventListener(VIEW_EVENT, listener);
	};
}

const current = () => window.location.search;

/**
 * Which replies of a thread show, and in what order, kept in the address
 * (`?sort=newest&show=author`), so Back, Forward, a reload and a shared link
 * keep them. `initial` is the view the server drew the page in.
 */
export function useReplyView(
	initial: ReplyView
): [ReplyView, (change: Partial<ReplyView>) => void] {
	const search = useSyncExternalStore(subscribe, current, () =>
		replyViewHref("", initial)
	);
	function choose(change: Partial<ReplyView>) {
		const { hash, pathname } = window.location;
		const before = replyViewOfSearch(current());
		const next = { ...before, ...change };
		if (next.show === before.show && next.sort === before.sort) {
			return;
		}
		window.history.pushState(
			null,
			"",
			replyViewHref(`${pathname}${current()}${hash}`, next)
		);
		window.dispatchEvent(new Event(VIEW_EVENT));
	}
	return [replyViewOfSearch(search), choose];
}
