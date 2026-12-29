"use client";

import { useEffect } from "react";
import { ignoreFailedView } from "@/src/lib/ignore-failed-view";
import { postIdOf, profileHandleOf, rememberVia } from "@/src/lib/post-via";
import { trackProfileVisit } from "@/src/lib/track-view";

/** The post a link sits in: a thread's row, or a card of the feed. */
function postAround(link: Element): string | null {
	const row = link.closest<HTMLElement>("[data-post-id]");
	if (row) {
		return row.dataset.postId ?? null;
	}
	const own = link
		.closest("article")
		?.querySelector<HTMLAnchorElement>('a[href^="/posts/"]');
	return own ? postIdOf(own.pathname) : null;
}

function onOpen(event: MouseEvent) {
	// The right button opens a menu, not the link.
	if (event.button > 1 || !(event.target instanceof Element)) {
		return;
	}
	const link = event.target.closest<HTMLAnchorElement>('a[href^="/people/"]');
	const handle = link && profileHandleOf(link.pathname);
	const postId = handle && postAround(link);
	if (handle && postId) {
		rememberVia(postId, handle);
		ignoreFailedView(trackProfileVisit(postId, handle));
	}
}

/**
 * Counts an open of a profile from a post, for the insights of its author.
 * The API leaves out a profile that is not the author's. Renders nothing.
 */
export function PostVisitTracker() {
	useEffect(() => {
		document.addEventListener("click", onOpen, true);
		document.addEventListener("auxclick", onOpen, true);
		return () => {
			document.removeEventListener("click", onOpen, true);
			document.removeEventListener("auxclick", onOpen, true);
		};
	}, []);
	return null;
}
