"use client";

import { type RefObject, useEffect, useState } from "react";
import {
	PILL_PHONE_QUERY,
	type PillPlacement,
	pillPlacement,
} from "@/src/lib/new-posts-place";
import { scrollArea, viewTopOf } from "@/src/lib/scroll-area";

/**
 * Where the new posts pill goes now: by the width of the window, and on
 * wider screens by whether the tab row (`tabs`) has scrolled under the top.
 */
export function usePillPlacement(
	tabs: RefObject<HTMLElement | null>
): PillPlacement {
	// Until the browser says otherwise: a wide screen, tabs in view.
	const [width, setWidth] = useState(Number.POSITIVE_INFINITY);
	const [spot, setSpot] = useState({ tabsTop: 0, viewTop: 0 });

	useEffect(() => {
		const phones = window.matchMedia(PILL_PHONE_QUERY);
		const update = () => setWidth(window.innerWidth);
		update();
		phones.addEventListener("change", update);
		return () => phones.removeEventListener("change", update);
	}, []);

	useEffect(() => {
		const row = tabs.current;
		if (!row) {
			return;
		}
		const root = scrollArea(row);
		// Fully in view and partly hidden are the two states that matter, so
		// the observer only reports as the row crosses the edge.
		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries.at(-1);
				if (entry) {
					setSpot({
						tabsTop: entry.boundingClientRect.top,
						viewTop: entry.rootBounds?.top ?? viewTopOf(root),
					});
				}
			},
			{ root, threshold: [0, 1] }
		);
		observer.observe(row);
		return () => observer.disconnect();
	}, [tabs]);

	return pillPlacement({ ...spot, width });
}
