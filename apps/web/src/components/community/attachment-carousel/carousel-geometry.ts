/*
 * Where each photo sits in the carousel, and the small rules around it.
 * Adapted from Bencho's Carousel block (MIT, Lorenzo Cabra,
 * https://github.com/cabralorenzo/bencho, see LICENSE in this folder).
 *
 * The turntable is seen from the front: the photo in front fills the frame,
 * the others stand behind it, each a little smaller, higher and turned, so
 * their edges show over the top. A turn swings the front photo out to the
 * side and round to the back while the next one comes forward.
 *
 * `turn` counts photo steps and is never wrapped: 0 puts the first photo in
 * front, 1.5 is half way between the second and the third. Each photo's place
 * is worked out from it, so a drag, a settle and a key press all read one
 * number. Lengths are fractions of the frame (x of its width, y of its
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

/** Full: the photos lean and shrink behind. Plain: less motion, a flat slide. */
export type CarouselMotion = "full" | "plain";

/** Each step back a photo is this much smaller... */
const DEPTH_SCALE = 0.05;
/** ...and rides this much higher, in frame heights, so its top edge shows. */
const DEPTH_LIFT = 0.05;
/**
 * How far out to the side a photo swings on its way round, in frame widths.
 * Far enough to be wholly outside the frame (which clips its sides) at the
 * half way point, where it changes from in front of the pile to behind it,
 * so that change is never seen.
 */
const SWING = 1.05;
/** Paint order of the front photo; each step back paints lower. */
const FRONT_Z = 100;
const Z_STEP = 10;

/**
 * Every photo behind the front one rests at its own small angle. Numbers
 * that are merely different, not a pattern, so the pile reads as photos
 * somebody put down. The front photo always stands straight.
 */
const BACK_ANGLES = [-2.4, 1.8, -1.2, 2.6];

const backAngleOf = (index: number) =>
	BACK_ANGLES[index % BACK_ANGLES.length] ?? 0;

export interface Spot {
	/** Degrees. */
	angle: number;
	scale: number;
	/** Frame widths from the centre of the frame. */
	x: number;
	/** Frame heights from the centre of the frame. */
	y: number;
	z: number;
}

function restingSpot(
	index: number,
	depth: number,
	motion: CarouselMotion
): Spot {
	if (motion === "plain") {
		return { angle: 0, scale: 1, x: 0, y: 0, z: FRONT_Z - depth * Z_STEP };
	}
	return {
		angle: backAngleOf(index) * Math.min(1, depth),
		scale: 1 - depth * DEPTH_SCALE,
		x: 0,
		y: -depth * DEPTH_LIFT,
		z: Math.round(FRONT_Z - depth * Z_STEP),
	};
}

/**
 * Where photo `index` sits when the carousel is at `turn`. Its place in the
 * pile, `depth`, runs from 0 (front) to count - 1 (back) as the turn moves.
 * Between the back and the front again it is on its way round: out to the
 * left and back in, painted over the pile only for the front half of that.
 */
export function spotOf(
	index: number,
	turn: number,
	count: number,
	motion: CarouselMotion
): Spot {
	const depth = (((index - turn) % count) + count) % count;
	const back = count - 1;
	if (depth <= back) {
		return restingSpot(index, depth, motion);
	}
	// 0 at the back of the pile, 1 in front again.
	const around = depth - back;
	const from = restingSpot(index, back, motion);
	return {
		angle: mix(from.angle, 0, around),
		scale: mix(from.scale, 1, around),
		x: -Math.sin(Math.PI * around) * SWING,
		y: mix(from.y, 0, around),
		z: around > 0.5 ? FRONT_Z + 1 : 0,
	};
}

/** The slot's transform for a spot. Percentages are of the frame itself. */
export function slotTransform(spot: Spot): string {
	const x = (spot.x * 100).toFixed(2);
	const y = (spot.y * 100).toFixed(2);
	return `translate(-50%, -50%) translate(${x}%, ${y}%) rotate(${spot.angle.toFixed(2)}deg) scale(${spot.scale.toFixed(4)})`;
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

/** Of the frame's width, how far a drag goes to turn one step. */
export const PULL_PER_FRAME = 0.5;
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

/** Tallest and widest shape the frame takes: 4:5 portrait to 16:9. */
const FRAME_RATIO_MIN = 4 / 5;
const FRAME_RATIO_MAX = 16 / 9;

/**
 * The frame keeps the photo's own shape within the range feeds use, worked
 * out before the photo loads so the feed never jumps. Past either end the
 * photo is cropped to fit. A carousel takes the shape of its first photo.
 */
export function frameRatio(width: number, height: number): number {
	if (!(width > 0 && height > 0)) {
		// Unknown, as for a story's picture: the shape most link pictures have.
		return FRAME_RATIO_MAX;
	}
	return clamp(width / height, FRAME_RATIO_MIN, FRAME_RATIO_MAX);
}
