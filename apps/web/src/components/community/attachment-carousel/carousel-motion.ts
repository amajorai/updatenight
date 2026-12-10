/*
 * Small helpers of the photo carousel: two number helpers, the reduced
 * motion preference, and whether a carousel is in view. Adapted from Bencho's
 * Carousel block (MIT, Lorenzo Cabra, https://github.com/cabralorenzo/bencho,
 * see LICENSE in this folder).
 */

import type { RefObject } from "react";
import { useEffect, useState, useSyncExternalStore } from "react";

export const clamp = (value: number, low: number, high: number) =>
	Math.min(high, Math.max(low, value));

export const mix = (from: number, to: number, amount: number) =>
	from + (to - from) * amount;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeToMotion(onChange: () => void) {
	const query = window.matchMedia(REDUCED_MOTION);
	query.addEventListener("change", onChange);
	return () => query.removeEventListener("change", onChange);
}

/**
 * True when the person asked the system for less motion. The server render
 * assumes motion is fine; the browser corrects it on hydration without a
 * mismatch warning.
 */
export function useReducedMotion(): boolean {
	return useSyncExternalStore(
		subscribeToMotion,
		() => window.matchMedia(REDUCED_MOTION).matches,
		() => false
	);
}

/** How far outside the screen a carousel still counts as in view. */
const IN_VIEW_MARGIN = "120px";

/**
 * True while the element is on screen or about to be. Only the carousel in
 * view animates and plays its video: off screen a turn lands at once.
 */
export function useInView(element: RefObject<Element | null>): boolean {
	const [inView, setInView] = useState(false);
	useEffect(() => {
		const el = element.current;
		if (!el || typeof IntersectionObserver === "undefined") {
			setInView(true);
			return;
		}
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					setInView(entry.isIntersecting);
				}
			},
			{ rootMargin: IN_VIEW_MARGIN }
		);
		observer.observe(el);
		return () => observer.disconnect();
	}, [element]);
	return inView;
}
