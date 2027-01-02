"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { scroller } from "../feed-live/use-feed-spot";

/**
 * Keeps the rows from the kept place on where they are on screen while the
 * posts in between come in above them. Call `hold` right before a page is
 * asked for: it holds until that page is in, and goes along when the reader
 * scrolls meanwhile.
 */
export function useHoldTail(loading: boolean) {
	const tail = useRef<HTMLDivElement>(null);
	const held = useRef<number | null>(null);

	useLayoutEffect(() => {
		if (!tail.current || held.current === null) {
			return;
		}
		const moved = tail.current.getBoundingClientRect().top - held.current;
		if (Math.abs(moved) > 1) {
			scroller(tail.current).scrollTop += moved;
		}
		if (!loading) {
			held.current = null;
		}
	});

	useEffect(() => {
		if (!(loading && tail.current)) {
			return;
		}
		const row = tail.current;
		const area = scroller(row);
		const target = area === document.scrollingElement ? window : area;
		const scrolled = () => {
			if (held.current !== null) {
				held.current = row.getBoundingClientRect().top;
			}
		};
		target.addEventListener("scroll", scrolled, { passive: true });
		return () => target.removeEventListener("scroll", scrolled);
	}, [loading]);

	const hold = useCallback(() => {
		held.current = tail.current?.getBoundingClientRect().top ?? null;
	}, []);

	return { hold, tail };
}
