/*
 * Where each photo card sits on the ring, and the small rules around it.
 * Adapted from Bencho's Carousel block (MIT, Lorenzo Cabra,
 * https://github.com/cabralorenzo/bencho, see LICENSE in this folder).
 *
 * The cards stand on a turntable. `turn` is a position in card steps that is
 * never wrapped: 0 puts the first photo in front, 1.5 is half way between the
 * second and the third. Wrapping it would send a card the long way round when
 * it crosses the seam.
 *
 * Lengths are fractions of the card itself (x of its width, y of its height),
 * written as percentages of the slot, so the ring scales with the card and the
 * card scales with the feed column in CSS. No measuring, no layout jump.
 */

import { clamp, mix } from "./carousel-spring";

/** One photo as the feed gives it. */
export interface CarouselPhoto {
	alt: string;
	height: number;
	url: string;
	width: number;
}

/** How the ring is laid out for one number of photos. */
export interface RingShape {
	/** Scale of the card at the very back. */
	back: number;
	/** How much higher the back card rides, in card heights. */
	lean: number;
	/** How far out to the sides the ring reaches, in card widths. */
	orbit: number;
	/** How far right the card straight behind moves, in card widths. */
	side: number;
}

/*
 * Two photos on a ring would put one exactly behind the other. So the pair
 * keeps the back card large and moves it to the right, where it shows beside
 * the front one like the next photo on a stack. Three and four photos lean the
 * ring back far enough that the card at the back shows over the front card's
 * top edge.
 */
const PAIR_SHAPE: RingShape = {
	back: 0.82,
	lean: 0.12,
	orbit: 0.46,
	side: 0.42,
};
const RING_SHAPE: RingShape = { back: 0.5, lean: 0.3, orbit: 0.52, side: 0 };

export function ringShapeFor(count: number): RingShape {
	return count === 2 ? PAIR_SHAPE : RING_SHAPE;
}

/**
 * Every card rests at its own small angle. Numbers that are merely different,
 * not a pattern, so the set reads as photos somebody put down.
 */
const CARD_ANGLES = [-4.2, 2.6, -1.4, 3.8, 1.7];
/** Drift periods in seconds that never line up, so no two cards bob together. */
const DRIFT_PERIODS = [4.7, 5.9, 6.7, 5.3, 7.1];

export const angleOf = (index: number) =>
	CARD_ANGLES[index % CARD_ANGLES.length] ?? 0;
export const driftPeriodOf = (index: number) =>
	DRIFT_PERIODS[index % DRIFT_PERIODS.length] ?? DRIFT_PERIODS[0];

export interface Spot {
	scale: number;
	/** Card widths from the centre of the stage. */
	x: number;
	/** Card heights from the centre of the stage. */
	y: number;
	/** Paint order: the cards are flat, so nearer must be painted later. */
	z: number;
}

/**
 * Where card `index` sits when the ring is at `turn`. One number drives it:
 * `near` is 1 at the front and 0 at the back, and sets the size, the lean
 * and the paint order together, so a card leaving swings out and back while
 * the next one swings in and forward without either knowing of the other.
 */
export function spotOf(
	index: number,
	turn: number,
	count: number,
	shape: RingShape
): Spot {
	const angle = (index - turn) * ((Math.PI * 2) / count);
	const near = (Math.cos(angle) + 1) / 2;
	const behind = Math.max(0, -Math.cos(angle));
	return {
		x: Math.sin(angle) * shape.orbit + behind * shape.side,
		y: -(1 - near) * shape.lean,
		scale: mix(shape.back, 1, near),
		z: Math.round(near * 100),
	};
}

/** The slot's transform for a spot. Percentages are of the card itself. */
export function slotTransform(spot: Spot, angle: number): string {
	const x = (spot.x * 100).toFixed(2);
	const y = (spot.y * 100).toFixed(2);
	return `translate(-50%, -50%) translate(${x}%, ${y}%) rotate(${angle}deg) scale(${spot.scale.toFixed(4)})`;
}

/** Index of the photo in front when the ring rests nearest to `turn`. */
export function frontIndex(turn: number, count: number): number {
	const rest = Math.round(turn) % count;
	return rest < 0 ? rest + count : rest;
}

/** How many steps an arrow key turns the ring: right brings the next photo. */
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

/** Of a card's width, how far a drag goes to turn the ring one step. */
export const PULL_PER_CARD = 0.68;
/** How far ahead of the release a throw looks, in milliseconds of travel. */
const TOSS_MS = 150;
/** A flick may carry two cards; past that you lose your place on the ring. */
const MOST_STEPS = 2;

/**
 * Where a released drag comes to rest: the position it reached plus what its
 * speed at release would still carry, rounded to a whole card.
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

/** Narrowest and widest shape a single photo keeps: 4:5 portrait to 1.91:1. */
const SINGLE_RATIO_MIN = 0.8;
const SINGLE_RATIO_MAX = 1.91;

/**
 * A single photo keeps its own shape within the range feeds use, so a wide
 * screenshot stays wide and a tall portrait does not take over the column.
 */
export function singleRatio(width: number, height: number): number {
	if (!(width > 0 && height > 0)) {
		return 1;
	}
	return clamp(width / height, SINGLE_RATIO_MIN, SINGLE_RATIO_MAX);
}
