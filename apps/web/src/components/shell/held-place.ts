"use client";

import { type RefObject, useEffect } from "react";

/**
 * Longer than the left menu takes to close: 110ms of waiting and 340ms of
 * moving (src/styles/rail.css).
 */
const HOLD_MS = 600;

/** How long to wait for a menu that a busy computer is still moving by then. */
const LOOK_AGAIN_MS = 150;

/** Less than this is rounding: some browsers scroll by whole pixels. */
const MIN_DRIFT = 0.5;

/** What moves the page: from then on nothing is held. */
const TAKE_OVER = ["wheel", "touchmove", "keydown"] as const;

/** Boxes that do not scroll along with the text around them. */
const OUT_OF_FLOW = new Set(["absolute", "fixed", "sticky"]);

interface Held {
	anchor: Element;
	place: number;
}

type StyleOf = (
	element: Element
) => Pick<CSSStyleDeclaration, "display" | "position">;

/**
 * The first thing in `root` that a reader sees whole, between `top` and
 * `bottom` on the screen; else the deepest box that runs over the top edge.
 */
export function readingPoint(
	root: Element,
	top: number,
	bottom: number,
	styleOf: StyleOf = (element) => getComputedStyle(element)
): Element | null {
	for (const child of root.children) {
		const { display, position } = styleOf(child);
		if (display === "none" || OUT_OF_FLOW.has(position)) {
			continue;
		}
		if (display === "contents") {
			const inside = readingPoint(child, top, bottom, styleOf);
			if (inside) {
				return inside;
			}
			continue;
		}
		const box = child.getBoundingClientRect();
		if (box.height === 0 || box.bottom <= top + 1 || box.top >= bottom) {
			continue;
		}
		return box.top >= top - 1
			? child
			: (readingPoint(child, top, bottom, styleOf) ?? child);
	}
	return null;
}

/**
 * Keeps what is being read in place while the left menu opens or closes.
 * The page beside it gets narrower then, so posts above the reader wrap
 * anew and get taller. Chrome and Firefox move the scroll along on their own
 * (scroll anchoring). Safari has that only from version 27, and WebKit was
 * still seen to jump on the first opening (#235). So this measures: where
 * the text was before the menu moved, and after every layout until it is
 * done. Where the browser did it already there is nothing left to move.
 *
 * Closing holds what opening held. Pictures get smaller with the column, so
 * the text under them moves while the menu is open; another thing held on the
 * way back would leave the page a little further down than it was.
 */
function holdBeside(rail: HTMLElement, area: HTMLElement, column: Element) {
	let held: Held | null = null;
	let last: Held | null = null;
	let moving = false;
	/** Where the page was scrolled to since a press, while a hold runs. */
	let pressedAt: number | null = null;
	let timer: number | undefined;

	const placeOf = (anchor: Element) =>
		anchor.getBoundingClientRect().top - area.getBoundingClientRect().top;
	const correct = () => {
		if (!held?.anchor.isConnected) {
			return;
		}
		if (pressedAt !== null && area.scrollTop !== pressedAt) {
			release();
			return;
		}
		const drift = placeOf(held.anchor) - held.place;
		if (Math.abs(drift) > MIN_DRIFT) {
			area.scrollTop += drift;
			if (pressedAt !== null) {
				pressedAt = area.scrollTop;
			}
		}
	};
	// It reports after layout and before paint, so no wrong frame shows.
	const observer = new ResizeObserver(correct);
	const release = () => {
		window.clearTimeout(timer);
		observer.disconnect();
		held = null;
		pressedAt = null;
	};
	// A press while the menu still moves, such as a click on a post right after
	// leaving the menu, holds on: letting go there makes the page jump. But it
	// can scroll too, by the scrollbar or a button that goes to the top. So from
	// then on any scroll that is not from here ends the hold.
	const onPress = () => {
		if (held) {
			pressedAt = area.scrollTop;
		}
	};
	const finish = () => {
		correct();
		if (!held) {
			return;
		}
		// The menu can start late. Letting go before it stands still would let
		// the page jump, so it has to stand still at two looks after another.
		const before = moving;
		moving = rail.getAnimations().length > 0;
		if (moving || before) {
			timer = window.setTimeout(finish, LOOK_AGAIN_MS);
			return;
		}
		last = held;
		release();
	};
	/** What the last move held, while it is still where that move left it. */
	const sameAsLast = () =>
		last?.anchor.isConnected &&
		Math.abs(placeOf(last.anchor) - last.place) <= MIN_DRIFT
			? last
			: null;
	// Every caller runs before the menu's first moved frame. A hold that still
	// runs keeps the place it has.
	const hold = () => {
		if (!held) {
			if (area.scrollTop <= 0) {
				return;
			}
			held = sameAsLast();
			if (!held) {
				const view = area.getBoundingClientRect();
				const anchor = readingPoint(column, view.top, view.bottom);
				if (!anchor) {
					return;
				}
				held = { anchor, place: placeOf(anchor) };
			}
			observer.observe(column);
		}
		window.clearTimeout(timer);
		moving = false;
		timer = window.setTimeout(finish, HOLD_MS);
	};
	// Focus that goes into the page scrolls to where it lands. By a press it
	// lands where the reader already looks.
	const onFocusOut = (event: FocusEvent) => {
		const next = event.relatedTarget;
		const intoPage = next instanceof Node && column.contains(next);
		if (intoPage && pressedAt === null) {
			release();
		} else {
			hold();
		}
	};
	// The account menu keeps the rail open, and closes from anywhere.
	const popup = new MutationObserver(hold);
	popup.observe(rail, {
		attributeFilter: ["data-popup-open"],
		subtree: true,
	});

	rail.addEventListener("pointerenter", hold);
	rail.addEventListener("pointerleave", hold);
	rail.addEventListener("focusin", hold);
	rail.addEventListener("focusout", onFocusOut);
	window.addEventListener("pointerdown", onPress, { capture: true });
	for (const name of TAKE_OVER) {
		window.addEventListener(name, release, { capture: true, passive: true });
	}
	return () => {
		release();
		popup.disconnect();
		rail.removeEventListener("pointerenter", hold);
		rail.removeEventListener("pointerleave", hold);
		rail.removeEventListener("focusin", hold);
		rail.removeEventListener("focusout", onFocusOut);
		window.removeEventListener("pointerdown", onPress, { capture: true });
		for (const name of TAKE_OVER) {
			window.removeEventListener(name, release, { capture: true });
		}
	};
}

/** holdBeside for the site rail. Some pages have no rail, so it looks again on each. */
export function useHeldPlace(
	rail: RefObject<HTMLElement | null>,
	pathname: string
) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: the rail comes and goes with the page
	useEffect(() => {
		const element = rail.current;
		const area = element?.closest("main");
		const column = element?.parentElement?.querySelector(
			":scope > [data-page-column]"
		);
		if (element && area && column) {
			return holdBeside(element, area, column);
		}
	}, [pathname]);
}
