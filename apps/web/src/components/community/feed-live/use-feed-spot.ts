"use client";

import { type RefObject, useEffect, useLayoutEffect } from "react";
import {
	arriveAtFeed,
	type FeedAnchor,
	type FeedSpot,
	keepFeedHref,
	keepFeedTop,
} from "@/src/lib/feed-spot";

/** How long Back keeps putting the reader on their row while pictures settle. */
const SETTLE_MS = 2000;

/** Sent to the scroll box by what moves the reader itself: Back gives up. */
export const TAKE_OVER = "un-take-over";

/** The box the page scrolls in: the page area, else the window. */
export function scroller(element: HTMLElement): HTMLElement {
	return (
		element.closest<HTMLElement>("main") ??
		(document.scrollingElement as HTMLElement)
	);
}

/** The top of the view inside `area`, on screen. */
export function viewTop(area: HTMLElement): number {
	return area === document.scrollingElement
		? 0
		: area.getBoundingClientRect().top;
}

/** The first row link at or under the top of the view: the reader's row. */
function anchorOf(root: HTMLElement, area: HTMLElement): FeedAnchor | null {
	const top = viewTop(area);
	const seen = new Map<string, number>();
	for (const link of root.querySelectorAll<HTMLAnchorElement>("a[href]")) {
		const href = link.getAttribute("href") ?? "";
		const nth = seen.get(href) ?? 0;
		seen.set(href, nth + 1);
		const box = link.getBoundingClientRect();
		if (box.height > 0 && box.top >= top) {
			return { href, nth, offset: box.top - top };
		}
	}
	return null;
}

/** The link `anchor` names, as the feed shows now. */
function findAnchor(
	root: HTMLElement,
	anchor: FeedAnchor
): HTMLAnchorElement | null {
	let nth = 0;
	for (const link of root.querySelectorAll<HTMLAnchorElement>("a[href]")) {
		if (link.getAttribute("href") === anchor.href) {
			if (nth === anchor.nth) {
				return link;
			}
			nth += 1;
		}
	}
	return null;
}

/**
 * Keeps the reader's spot in the feed while it shows, and puts them back on
 * it when they come Back (`back`). `tab` is the tab shown, so Back comes to
 * the address of that tab.
 */
export function useFeedSpot(
	root: RefObject<HTMLElement | null>,
	back: FeedSpot | null,
	tab: string
) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: once, as the feed shows
	useLayoutEffect(() => {
		arriveAtFeed(back);
		const element = root.current;
		if (!element) {
			return;
		}
		const area = scroller(element);
		const target = back?.top ?? 0;
		const anchor = back?.anchor ?? null;
		let stop = !back || target <= 0;
		// The reader's row where it was in the view, else the same distance
		// down: rows above it can load at another height than they had.
		const place = () => {
			if (stop) {
				return;
			}
			const room = area.scrollHeight - area.clientHeight;
			const link = anchor ? findAnchor(element, anchor) : null;
			const want = link
				? area.scrollTop +
					link.getBoundingClientRect().top -
					viewTop(area) -
					(anchor?.offset ?? 0)
				: target;
			const next = Math.max(0, Math.min(Math.round(want), room));
			if (Math.abs(area.scrollTop - next) > 1) {
				area.scrollTop = next;
			}
		};
		// The reader takes over: Back stops moving the page.
		const giveUp = () => {
			stop = true;
		};
		place();
		const frame = requestAnimationFrame(place);
		const settle = window.setInterval(place, 100);
		const end = window.setTimeout(giveUp, SETTLE_MS);
		const takeOver = [
			"wheel",
			"touchstart",
			"keydown",
			"pointerdown",
			TAKE_OVER,
		];
		for (const name of takeOver) {
			area.addEventListener(name, giveUp, { passive: true });
		}
		// A layout effect, so it stops listening before the next page moves
		// the scroll: the spot stays where the reader left it. Once a frame,
		// as scroll events can come faster.
		let pending = 0;
		const keep = () => {
			pending = 0;
			keepFeedTop(area.scrollTop, anchorOf(element, area));
		};
		const track = () => {
			if (!pending) {
				pending = requestAnimationFrame(keep);
			}
		};
		area.addEventListener("scroll", track, { passive: true });
		return () => {
			stop = true;
			cancelAnimationFrame(frame);
			if (pending) {
				cancelAnimationFrame(pending);
				keep();
			}
			window.clearInterval(settle);
			window.clearTimeout(end);
			for (const name of takeOver) {
				area.removeEventListener(name, giveUp);
			}
			area.removeEventListener("scroll", track);
		};
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the address follows the tab
	useEffect(() => {
		keepFeedHref();
	}, [tab]);
}
