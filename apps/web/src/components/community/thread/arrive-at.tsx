"use client";

import { useEffect } from "react";

/**
 * Put inside the part of a page that links point at with `#id`. A link inside
 * the site shows the page's loading boxes first, and the router looks for the
 * part only then, finds none and leaves the reader as far down as they were
 * in the list. This brings them to the part once it is there, unless it
 * already shows in the upper half of the screen: lower down, a heading at the
 * very edge would count as shown while nobody can read what is under it.
 */
export function ArriveAt({ id }: { id: string }) {
	useEffect(() => {
		const target = document.getElementById(id);
		if (!target || window.location.hash !== `#${id}`) {
			return;
		}
		const { top } = target.getBoundingClientRect();
		if (top < 0 || top > window.innerHeight / 2) {
			target.scrollIntoView();
		}
	}, [id]);

	return null;
}
