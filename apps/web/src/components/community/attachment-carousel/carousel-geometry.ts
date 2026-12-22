/*
 * Where each photo sits in the carousel, and the small rules around it.
 * Adapted from Bencho's Carousel block (MIT, Lorenzo Cabra,
 * https://github.com/cabralorenzo/bencho, see LICENSE in this folder).
 *
 * The photos sit on a ring seen slightly from above, as in Ryu's chat
 * carousel: the front photo is full size in the middle, the others stand out
 * to its sides and behind it, smaller and higher, so their edges show. A turn
 * moves every photo one place round the ring.
 *
 * `turn` counts photo steps and is never wrapped: 0 puts the first photo in
 * front, 1.5 is half way between the second and the third. Each photo's place
 * is worked out from it, so a drag, a settle and a key press all read one
 * number. Lengths are fractions of a card (x of its width, y of its
 * height), written as percentages of the slot, so nothing is measured.
 */

import { clamp, mix } from "./carousel-motion";

/**
 * One piece of media as the feed gives it: a photo unless `kind` says it is
 * a video file or an embedded player (YouTube, Vimeo). Width and height are
 * 0 when unknown.
 */
export interface CarouselPhoto {
	alt: string;
	height: number;
	kind?: "embed" | "image" | "video";
	/** The still of a video or an embed, shown until it plays. */
	poster?: string;
	url: string;
	width: number;
}

/** Whether a piece of media moves: a video file or an embedded player. */
export const isMoving = (photo: CarouselPhoto) =>
	photo.kind === "video" || photo.kind === "embed";

/**
 * The ring, in card sizes. Each card is CARD_WIDTH of the column wide and
 * keeps the frame's shape. The ring reaches ORBIT card widths out to each
 * side; a card at the back is drawn at BACK_SCALE and sits LEAN card heights
 * higher than the front one, so its top edge shows over it. With these
 * numbers every card of two to six stays inside the column at every point of
 * a turn, so nothing is clipped.
 */
export const CARD_WIDTH = 0.6;
const ORBIT = 0.42;
export const BACK_SCALE = 0.6;
export const LEAN = 0.315;

export interface Spot {
	scale: number;
	/** Card widths from the centre of the ring. */
	x: number;
	/** Card heights from the centre of the ring; up is negative. */
	y: number;
	z: number;
}

/**
 * Where photo `index` sits when the carousel is at `turn`: on a ring seen
 * slightly from above, the front one full size, the rest out to the sides
 * and smaller as they go round the back. Every card stands straight: no
 * resting angle and no lean under the pointer.
 */
export function spotOf(index: number, turn: number, count: number): Spot {
	const angle = (index - turn) * ((Math.PI * 2) / count);
	// 1 in front, 0 at the back.
	const near = (Math.cos(angle) + 1) / 2;
	return {
		scale: mix(BACK_SCALE, 1, near),
		x: Math.sin(angle) * ORBIT,
		y: -(1 - near) * LEAN,
		z: Math.round(near * 100),
	};
}

/** The slot's transform for a spot. Percentages are of the card itself. */
export function slotTransform(spot: Spot): string {
	const x = (spot.x * 100).toFixed(2);
	const y = (spot.y * 100).toFixed(2);
	return `translate(-50%, -50%) translate(${x}%, ${y}%) scale(${spot.scale.toFixed(4)})`;
}

/** Index of the photo in front when the carousel rests nearest to `turn`. */
export function frontIndex(turn: number, count: number): number {
	const rest = Math.round(turn) % count;
	return rest < 0 ? rest + count : rest;
}

/** How many steps an arrow key turns it: right brings the next photo. */
export function keyStep(key: string): number {
	if (key === "ArrowRight") {
		return 1;
	}
	if (key === "ArrowLeft") {
		return -1;
	}
	return 0;
}

/** The shortest number of steps, either way round, that brings `target` to the front. */
export function stepsToFront(
	target: number,
	turn: number,
	count: number
): number {
	let steps = (target - frontIndex(turn, count)) % count;
	if (steps > count / 2) {
		steps -= count;
	} else if (steps < -count / 2) {
		steps += count;
	}
	return steps;
}

/** Of a card's width, how far a drag goes to turn one step. */
export const PULL_PER_FRAME = 0.6;
/** How far ahead of the release a throw looks, in milliseconds of travel. */
const TOSS_MS = 150;
/** A flick may carry two photos; past that you lose your place. */
const MOST_STEPS = 2;

/**
 * Where a released drag comes to rest: the position it reached plus what its
 * speed at release would still carry, rounded to a whole photo.
 */
export function throwTarget(
	turn: number,
	velocity: number,
	pull: number
): number {
	const carry = clamp((-velocity * TOSS_MS) / pull, -MOST_STEPS, MOST_STEPS);
	return Math.round(turn + carry);
}

/** The photo's own description, or a plain one when the author gave none. */
export function photoAlt(
	alt: string,
	index: number,
	count: number,
	author: string
): string {
	return alt.trim() || `Photo ${index + 1} of ${count} from ${author}`;
}

/** The shape a picture is drawn in until its own is known: most link pictures. */
export const FALLBACK_RATIO = 16 / 9;
/**
 * The tallest box a picture is drawn in, 4:5 portrait. A taller picture
 * keeps its own shape and is drawn narrower, so a phone screenshot never
 * makes the feed a screen long. On a wide column 4:5 is still very tall, so
 * the style sheet also stops the box at a height (--un-car-max-h).
 */
const TALLEST_BOX = 4 / 5;
/** The widest box, 2:1. A wider panorama fills the width and is shorter. */
const WIDEST_BOX = 2;
/**
 * How much wider than the box the widest picture may be. A card behind
 * stands about half the box's height up, so a front card at least 1 / 1.8
 * of the box's height still reaches it: no gap opens between them.
 */
const WIDE_SLACK = 1.8;

/** A picture's own shape, width over height, or null when it is unknown. */
export function photoRatio(width: number, height: number): number | null {
	return width > 0 && height > 0 ? width / height : null;
}

/** The widest the post column gets, in pixels. */
const COLUMN_WIDTH = 700;
/** The tallest a picture stands in the feed, in pixels: --un-car-max-h. */
const TALLEST_PICTURE = 480;

/**
 * How wide a picture is drawn, for the browser to pick the copy to load: the
 * column, or a card of the ring, and never wider than its height allows.
 */
export function photoSizes(ratio: number, inRing: boolean): string {
	const share = inRing ? CARD_WIDTH : 1;
	const wide = Math.min(COLUMN_WIDTH * share, TALLEST_PICTURE * ratio);
	return `(min-width: 700px) ${Math.ceil(wide)}px, ${share * 100}vw`;
}

/** A drawing or a GIF, by the ending of its address. */
const DRAWING_OR_GIF = /\.(?:svg|gif)(?:$|[?#])/i;

/**
 * Whether the site can make smaller copies of a picture: one on the web, and
 * no drawing (SVG) or GIF, which stay as they are.
 */
export const canResize = (url: string) =>
	url.startsWith("https://") && !DRAWING_OR_GIF.test(url);

/**
 * The box every picture of a post is drawn in, kept between 4:5 and 2:1.
 * Each picture keeps its own shape inside it and is never cut: a wider one
 * is shorter than the box, a taller one narrower. The box is as tall as the
 * tallest picture, so a portrait next to a panorama stays a good size, but
 * no taller than lets the widest picture, in front, still reach the cards
 * behind it.
 */
export function boxRatio(ratios: readonly number[]): number {
	if (ratios.length === 0) {
		return FALLBACK_RATIO;
	}
	const tallest = Math.min(...ratios);
	const widest = Math.max(...ratios) / WIDE_SLACK;
	return clamp(Math.max(tallest, widest), TALLEST_BOX, WIDEST_BOX);
}
