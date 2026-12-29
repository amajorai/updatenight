"use client";

import { useEffect, useRef } from "react";
import { recallListMemory, rememberList } from "@/src/lib/list-memory";
import { followListPlace } from "@/src/lib/list-place";
import { scrollArea } from "@/src/lib/scroll-area";

/** What a reader does to take over the scroll. */
const TAKES_OVER = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Put inside a list that is on the page in full: Back, Forward and a reload
 * bring the reader to where they were. Lists that load more pages have this
 * in InfiniteList. Give it a `key` when the same page shows another list.
 */
export function ListPlace() {
	const mark = useRef<HTMLSpanElement>(null);

	useEffect(() => {
		const target = mark.current;
		if (!target) {
			return;
		}
		return followListPlace(
			{
				nextFrame: (run) => {
					const frame = requestAnimationFrame(run);
					return () => cancelAnimationFrame(frame);
				},
				now: () => performance.now(),
				onReader: ({ act, scroll }) => {
					// The page scrolls inside its own area, and a short list has
					// none yet. Scroll events do not bubble, so catch them going
					// down, and only those of the area the list is in.
					const onScroll = (event: Event) => {
						const area = scrollArea(target);
						if (event.target === (area ?? document)) {
							scroll();
						}
					};
					const options = { capture: true, passive: true } as const;
					document.addEventListener("scroll", onScroll, options);
					for (const name of TAKES_OVER) {
						document.addEventListener(name, act, options);
					}
					return () => {
						document.removeEventListener("scroll", onScroll, options);
						for (const name of TAKES_OVER) {
							document.removeEventListener(name, act, options);
						}
					};
				},
				remember: rememberList,
				scrollTo: (top) => {
					(scrollArea(target) ?? window).scrollTo({
						behavior: "instant",
						top,
					});
				},
				top: () =>
					target.isConnected
						? (scrollArea(target)?.scrollTop ?? window.scrollY)
						: null,
			},
			recallListMemory()
		);
	}, []);

	return <span hidden ref={mark} />;
}
