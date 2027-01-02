"use client";

import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode, RefObject } from "react";
import { useEffect, useRef, useState } from "react";
import {
	cornerMargin,
	corners,
	keyboardBottom,
	keyboardInset,
	reachesInto,
	replyLift,
} from "../reply-float";

const SCROLLS = /(auto|scroll)/;

/**
 * What stands in the bottom right corner, and the height of each dock that
 * reaches into its place. A dock in the middle of a wide screen is in neither,
 * so the corner stays as it is.
 */
const LIFTS = [
	{ heights: new Map<string, number>(), name: "--un-reply-lift", of: "button" },
	{ heights: new Map<string, number>(), name: "--un-toast-lift", of: "toasts" },
] as const;

function publishLifts() {
	for (const { heights, name } of LIFTS) {
		document.documentElement.style.setProperty(
			name,
			`${replyLift(heights.values())}px`
		);
	}
}

const screenSize = () => ({
	height: window.innerHeight,
	width: window.innerWidth,
});

/**
 * Lifts the Ask button and the toasts above a dock while it is in their
 * corner. `element` is as wide as the dock can get, so opening the composer
 * does not change whether they are in its way. Returns the undo.
 */
function keepCornerFree(id: string, element: HTMLElement): () => void {
	let watches: IntersectionObserver[] = [];
	// Measured here each time. What the observers saw can be a frame old, from
	// before the page took its new size.
	const publish = () => {
		const box = element.getBoundingClientRect();
		const screen = screenSize();
		const places = corners(screen.width);
		for (const { heights, of } of LIFTS) {
			if (reachesInto(places[of], box, screen)) {
				heights.set(id, box.height);
			} else {
				heights.delete(id);
			}
		}
		publishLifts();
	};
	// The corner is measured from the screen, so a new size is a new corner.
	const watch = () => {
		for (const old of watches) {
			old.disconnect();
		}
		const screen = screenSize();
		const places = corners(screen.width);
		watches = LIFTS.map(({ of }) => {
			const seen = new IntersectionObserver(publish, {
				rootMargin: cornerMargin(places[of], screen),
			});
			seen.observe(element);
			return seen;
		});
	};
	const sized = new ResizeObserver(publish);
	watch();
	sized.observe(element);
	window.addEventListener("resize", watch);
	return () => {
		window.removeEventListener("resize", watch);
		sized.disconnect();
		for (const old of watches) {
			old.disconnect();
		}
		for (const { heights } of LIFTS) {
			heights.delete(id);
		}
		publishLifts();
	};
}

/**
 * The bottom padding of the nearest scrolling ancestor. A sticky box measures
 * its `bottom` from inside that padding, not from the screen's edge.
 */
function scrollerPadding(element: HTMLElement | null): number {
	let node = element?.parentElement ?? null;
	while (node) {
		const style = getComputedStyle(node);
		if (SCROLLS.test(style.overflowY)) {
			return Number.parseFloat(style.paddingBottom) || 0;
		}
		node = node.parentElement;
	}
	return 0;
}

/** The distance the on-screen keyboard covers, kept up to date. */
function useKeyboardInset(): number {
	const [inset, setInset] = useState(0);
	useEffect(() => {
		const viewport = window.visualViewport;
		if (!viewport) {
			return;
		}
		const update = () =>
			setInset(
				keyboardInset({
					layoutHeight: window.innerHeight,
					viewportHeight: viewport.height,
					viewportOffsetTop: viewport.offsetTop,
				})
			);
		update();
		viewport.addEventListener("resize", update);
		viewport.addEventListener("scroll", update);
		return () => {
			viewport.removeEventListener("resize", update);
			viewport.removeEventListener("scroll", update);
		};
	}, []);
	return inset;
}

/**
 * The phone's reply bar: it sticks to the bottom of the screen, above the
 * tab bar and the home indicator, while the thread runs under it, and rests
 * at the end of the thread once that is in view, so the last reply is never
 * covered. With the on-screen keyboard up it stands on the keyboard.
 */
export function ReplyDock({
	children,
	className,
	id,
	reach,
}: {
	children: ReactNode;
	className?: string;
	/** One per dock on the page, for the Ask button's lift. */
	id: string;
	/** The part that shows, at its widest, when the dock's own row is wider. */
	reach?: RefObject<HTMLElement | null>;
}) {
	const box = useRef<HTMLDivElement>(null);
	const inset = useKeyboardInset();
	const bottom = keyboardBottom(
		inset,
		inset > 0 ? scrollerPadding(box.current) : 0
	);

	// While the bar reaches into their corner, the Ask button and the toasts
	// stand above it.
	useEffect(() => {
		const element = reach?.current ?? box.current;
		return element ? keepCornerFree(id, element) : undefined;
	}, [id, reach]);

	// Below lg the page's scroll area (main, pb-24) already ends 96px above the
	// screen's edge, and a sticky box measures from there. The tab bar sits at
	// 86px + the safe area, so the bar comes down by the 10px difference to
	// stand on the same line, just above it.
	return (
		<div
			className={cn(
				"sticky bottom-[calc(max(14px,env(safe-area-inset-bottom,0px))-10px)] z-30 mt-4 w-full lg:bottom-6",
				className
			)}
			ref={box}
			style={bottom === null ? undefined : { bottom }}
		>
			{children}
		</div>
	);
}
