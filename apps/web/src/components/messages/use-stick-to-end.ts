"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

/** Closer to the end than this counts as being at the end. */
const NEAR_PX = 160;

/**
 * Opens a conversation at its last message and stays there while new ones
 * arrive, unless the reader scrolled up. The page scrolls inside `<main>`.
 */
export function useStickToEnd(
	box: RefObject<HTMLElement | null>,
	{ count, firstId }: { count: number; firstId: string | undefined }
) {
	const near = useRef(true);
	const fromEnd = useRef<number | null>(null);

	useEffect(() => {
		const scroller = box.current?.closest("main");
		if (!scroller) {
			return;
		}
		const note = () => {
			near.current =
				scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <
				NEAR_PX;
		};
		// After the router, which opens a new page at its top.
		scroller.scrollTop = scroller.scrollHeight;
		scroller.addEventListener("scroll", note, { passive: true });
		// The field grows with what is written, and a phone's keyboard takes
		// half of the screen: the last message stays above both.
		const sizes = new ResizeObserver(() => {
			if (near.current) {
				scroller.scrollTop = scroller.scrollHeight;
			}
		});
		sizes.observe(scroller);
		if (box.current) {
			sizes.observe(box.current);
		}
		return () => {
			scroller.removeEventListener("scroll", note);
			sizes.disconnect();
		};
	}, [box]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when messages came in above or below
	useLayoutEffect(() => {
		const scroller = box.current?.closest("main");
		if (!scroller) {
			return;
		}
		if (fromEnd.current !== null) {
			scroller.scrollTop = scroller.scrollHeight - fromEnd.current;
			fromEnd.current = null;
		} else if (near.current) {
			scroller.scrollTop = scroller.scrollHeight;
		}
	}, [box, count, firstId]);

	return {
		/** Call right before older messages come in above: the view stays put. */
		keepPlace: () => {
			const scroller = box.current?.closest("main");
			fromEnd.current = scroller
				? scroller.scrollHeight - scroller.scrollTop
				: null;
		},
		/** The next change goes to the end, as after sending. */
		toEnd: () => {
			// Older messages that were all here already left their place behind.
			fromEnd.current = null;
			near.current = true;
		},
	};
}
