/*
 * The spring behind the press tilt of a photo card, the reduced motion
 * preference, and whether a carousel is in view. The spring is adapted from
 * Bencho's Carousel block (MIT, Lorenzo Cabra,
 * https://github.com/cabralorenzo/bencho, see LICENSE in this folder).
 */

import type { RefObject } from "react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/** The spring settles once both the distance and the speed fall under this. */
const REST = 0.02;
/** A frame at 60 frames a second, in milliseconds. */
const FRAME_MS = 16.67;
/** A dropped frame counts as at most this many frames, so a stall never flings. */
const MAX_FRAMES = 2.5;
/** Middle of the 0 to 100 tuning range: the press Bencho ships with. */
export const SPRING_TUNE = 50;

export const clamp = (value: number, low: number, high: number) =>
	Math.min(high, Math.max(low, value));

export const mix = (from: number, to: number, amount: number) =>
	from + (to - from) * amount;

/**
 * 0 to 100 into stiffness and per frame decay. 0 is heavy and arrives without
 * a ring, 50 overshoots a little, 100 is lively with two small rebounds.
 */
const springOf = (tune: number) => ({
	stiffness: 0.08 + (tune / 100) * 0.16,
	decay: 0.62 + (tune / 100) * 0.2,
});

/**
 * A value that springs toward `target`. Time is counted in frames and the
 * decay is raised to it, so a dropped frame loses the same energy as the two
 * frames it replaced. The loop stops as soon as the value has settled, so a
 * card at rest costs nothing. Work in pixels or in -1 to 1 ranges times a
 * factor; the rest threshold is absolute.
 */
export function useSpring(target: number, instant: boolean): number {
	const [value, setValue] = useState(target);
	const current = useRef(target);
	const velocity = useRef(0);

	useEffect(() => {
		if (instant) {
			current.current = target;
			velocity.current = 0;
			setValue(target);
			return;
		}
		const { stiffness, decay } = springOf(SPRING_TUNE);
		let frame = 0;
		let previous = 0;
		const tick = (now: number) => {
			const frames = previous
				? clamp((now - previous) / FRAME_MS, 0, MAX_FRAMES)
				: 1;
			previous = now;
			velocity.current += (target - current.current) * stiffness * frames;
			velocity.current *= decay ** frames;
			current.current += velocity.current * frames;
			if (
				Math.abs(target - current.current) < REST &&
				Math.abs(velocity.current) < REST
			) {
				current.current = target;
				velocity.current = 0;
				setValue(target);
				return;
			}
			setValue(current.current);
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [target, instant]);

	return value;
}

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
 * view animates: off screen its springs settle at once and no frame loop runs.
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
