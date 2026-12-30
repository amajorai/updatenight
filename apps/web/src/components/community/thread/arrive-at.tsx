"use client";

import { useEffect } from "react";

/** How long pictures and text above the part may still push it away. */
const SETTLE_MS = 10_000;

/** What a reader does to go somewhere else on the page themselves. */
const READER_MOVES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Put inside the part of a page that links point at with `#id`. A link inside
 * the site shows the page's loading boxes first, and the router looks for the
 * part only then, finds none and leaves the reader as far down as they were
 * in the list. This brings them to the part once it is there, unless it
 * already shows in the upper half of the screen: lower down, a heading at the
 * very edge would count as shown while nobody can read what is under it.
 *
 * What loads later above the part pushes it down again, so this looks again
 * each time the page changes its size, until the reader moves themselves.
 */
export function ArriveAt({ id }: { id: string }) {
	useEffect(() => {
		const target = document.getElementById(id);
		if (!target || window.location.hash !== `#${id}`) {
			return;
		}

		const arrive = () => {
			const { top } = target.getBoundingClientRect();
			if (top < 0 || top > window.innerHeight / 2) {
				target.scrollIntoView();
			}
		};
		arrive();

		const sizes = new ResizeObserver(arrive);
		// The page scrolls inside a box of its own, so the body keeps its size.
		for (let box = target.parentElement; box; box = box.parentElement) {
			sizes.observe(box);
		}
		const stop = () => {
			sizes.disconnect();
			clearTimeout(settled);
			for (const move of READER_MOVES) {
				window.removeEventListener(move, stop, true);
			}
		};
		const settled = setTimeout(stop, SETTLE_MS);
		for (const move of READER_MOVES) {
			window.addEventListener(move, stop, { capture: true, passive: true });
		}
		return stop;
	}, [id]);

	return null;
}
