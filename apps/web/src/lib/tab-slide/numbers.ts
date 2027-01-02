/** The sums behind sliding tabs, apart from the page so they can be tested. */

/** A finger has to go this far before it is a swipe or a scroll. */
const LOCK_PX = 8;

/** A finger this fast turns the tab even when it did not go far (px per ms). */
const FLICK_SPEED = 0.3;

/** A finger that rested this long before it let go has no speed left. */
const REST_MS = 80;

/** What the page gives way at the first and the last tab. */
const END_PULL = 4;

export const SLIDE_MS = 320;
export const SLIDE_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

/** Left or right, or not at all. */
export type Side = -1 | 1;

/** Which way a finger goes, null while it is too early to say. */
export function axisOf(dx: number, dy: number): "x" | "y" | null {
	const across = Math.abs(dx);
	const along = Math.abs(dy);
	if (Math.max(across, along) < LOCK_PX) {
		return null;
	}
	return across > along ? "x" : "y";
}

/**
 * How far the page goes with a finger that moved `moved`: just as far where
 * there is a tab on that side, a quarter of it where there is none.
 */
export function dragShift(
	moved: number,
	{ next, previous }: { next: boolean; previous: boolean },
	width: number
): number {
	const open = moved < 0 ? next : previous;
	const shift = open ? moved : moved / END_PULL;
	return Math.max(-width, Math.min(width, shift));
}

/** Where a finger was, and when. */
export interface Spot {
	t: number;
	x: number;
}

/** The speed of a finger as it lets go at `t`, in px per ms. */
export function speedAt(trail: readonly Spot[], t: number): number {
	const late = trail.filter((spot) => t - spot.t <= REST_MS);
	const first = late[0];
	const last = late.at(-1);
	if (!(first && last) || last.t <= first.t) {
		return 0;
	}
	return (last.x - first.x) / (last.t - first.t);
}

/**
 * The tab a finger turns to as it lets go: 1 for the next, -1 for the one
 * before, 0 to go back. A flick decides by its direction, a slow drag by
 * whether it went past the middle.
 */
export function turnOf({
	shift,
	speed,
	width,
}: {
	shift: number;
	speed: number;
	width: number;
}): Side | 0 {
	if (shift === 0) {
		return 0;
	}
	const side = shift < 0 ? 1 : -1;
	if (Math.abs(speed) > FLICK_SPEED) {
		return speed < 0 === shift < 0 ? side : 0;
	}
	return Math.abs(shift) > width / 2 ? side : 0;
}

/** Where the mark stands in its row, and how far that row is scrolled. */
export interface MarkPlace {
	height: number;
	left: number;
	scroll: number;
	top: number;
	width: number;
}

/** The place at `part` of the way (0 to 1) from one tab to another. */
export function between(
	from: MarkPlace,
	to: MarkPlace,
	part: number
): MarkPlace {
	const at = (a: number, b: number) => a + (b - a) * part;
	return {
		height: at(from.height, to.height),
		left: at(from.left, to.left),
		scroll: at(from.scroll, to.scroll),
		top: at(from.top, to.top),
		width: at(from.width, to.width),
	};
}

/** The foot of a page is out of the way of the higher tab this much sooner. */
const ROOM_LEAD = 3;

/**
 * How high the page is at `part` of the way from a tab to another one. There
 * is room for the higher of the two as soon as one sees a good part of it.
 */
export function roomAt(from: number, to: number, part: number): number {
	return to > from
		? from + (to - from) * Math.min(1, part * ROOM_LEAD)
		: to + (from - to) * Math.min(1, (1 - part) * ROOM_LEAD);
}

/** How far to scroll a row so that a tab stands in the middle of it. */
export function scrollToMiddle({
	content,
	left,
	view,
	width,
}: {
	content: number;
	left: number;
	view: number;
	width: number;
}): number {
	const middle = left + width / 2 - view / 2;
	return Math.max(0, Math.min(Math.max(0, content - view), middle));
}
