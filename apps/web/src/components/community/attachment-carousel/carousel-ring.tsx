"use client";

/*
 * Two to six photos or videos on a ring, like the image carousel in Ryu's
 * chat: the front photo in the middle, the others out to its sides and
 * behind it, smaller and higher. A drag, a flick, the arrow keys or the
 * arrows on hover turn it; a click on a photo at the side brings it round.
 * Adapted from Bencho's Carousel block (MIT, Lorenzo Cabra,
 * https://github.com/cabralorenzo/bencho, see LICENSE in this folder), with
 * its tilt taken out: the cards stand straight, never lean under the pointer
 * and never drift.
 *
 * The slot holds the place on the ring, written straight to the node on
 * every frame of a drag, so it never trails the finger.
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { KeyboardEvent, PointerEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CarouselCard } from "./carousel-card";
import {
	type CarouselPhoto,
	frontIndex,
	isMoving,
	keyStep,
	PULL_PER_FRAME,
	slotTransform,
	spotOf,
	stepsToFront,
	throwTarget,
} from "./carousel-geometry";
import { mix, useInView, useReducedMotion } from "./carousel-motion";

/** How long a turn takes to settle, in milliseconds. */
const SETTLE_MS = 620;
/** With less motion asked for, a short plain slide. */
const SLIDE_MS = 240;
/** A pointer that moves less than this, in pixels, is a tap, not a drag. */
const TAP_SLOP = 3;
/** Width of a card when nothing has been measured yet, in pixels. */
const FALLBACK_CARD_WIDTH = 320;

const easeOut = (t: number) => 1 - (1 - t) ** 4;

interface Drag {
	/** The photo the pointer went down on, if any. */
	hit: number | null;
	last: number;
	moved: boolean;
	pull: number;
	time: number;
	turn0: number;
	velocity: number;
	x0: number;
}

function photoUnder(target: EventTarget): number | null {
	if (!(target instanceof Element)) {
		return null;
	}
	const slot = target.closest<HTMLElement>("[data-photo-index]");
	return slot ? Number(slot.dataset.photoIndex) : null;
}

export function CarouselRing({
	eager = false,
	label,
	onBroken,
	onMeasure,
	onOpen,
	photos,
	ratios,
}: {
	/** Load the front picture at once. */
	eager?: boolean;
	/** A picture failed to load. */
	onBroken?: (url: string) => void;
	/** A picture with no size given loaded: its own shape. */
	onMeasure?: (url: string, ratio: number) => void;
	/** Names the group for screen readers, such as whose photos these are. */
	label: string;
	/** The front photo was clicked or Enter was pressed on it. */
	onOpen: (index: number) => void;
	photos: CarouselPhoto[];
	/** Each photo's own shape, in the same order. */
	ratios: number[];
}) {
	const count = photos.length;
	const still = useReducedMotion();
	const root = useRef<HTMLDivElement | null>(null);
	const inView = useInView(root);
	const slots = useRef<(HTMLDivElement | null)[]>([]);
	const turn = useRef(0);
	const aim = useRef(0);
	const settle = useRef(0);
	const drag = useRef<Drag | null>(null);
	const [held, setHeld] = useState(false);
	const [front, setFront] = useState(0);

	const paint = useCallback(() => {
		for (const [index, el] of slots.current.entries()) {
			if (!el) {
				continue;
			}
			const spot = spotOf(index, turn.current, count);
			el.style.transform = slotTransform(spot);
			el.style.zIndex = String(spot.z);
		}
	}, [count]);

	// Redrawn when less motion is asked for or given up. Off screen, a turn
	// that was still settling lands at once where it was going.
	useEffect(() => {
		if (!inView) {
			cancelAnimationFrame(settle.current);
			turn.current = aim.current;
		}
		paint();
	}, [inView, paint]);

	useEffect(() => () => cancelAnimationFrame(settle.current), []);

	/*
	 * Quart-out from wherever it is to a whole position. It starts from the
	 * live value, so a second swipe during a turn carries on instead of
	 * snapping back.
	 */
	function glide(to: number) {
		cancelAnimationFrame(settle.current);
		aim.current = to;
		setFront(frontIndex(to, count));
		const from = turn.current;
		if (!inView || from === to) {
			turn.current = to;
			paint();
			return;
		}
		const duration = still ? SLIDE_MS : SETTLE_MS;
		const start = performance.now();
		const tick = (now: number) => {
			const progress = Math.min(1, (now - start) / duration);
			turn.current = mix(from, to, easeOut(progress));
			paint();
			if (progress < 1) {
				settle.current = requestAnimationFrame(tick);
			}
		};
		settle.current = requestAnimationFrame(tick);
	}

	const step = (by: number) => glide(Math.round(aim.current) + by);

	function down(event: PointerEvent<HTMLDivElement>) {
		if (event.button !== 0) {
			return;
		}
		cancelAnimationFrame(settle.current);
		const cardWidth = slots.current[0]?.offsetWidth || FALLBACK_CARD_WIDTH;
		drag.current = {
			hit: photoUnder(event.target),
			last: event.clientX,
			moved: false,
			pull: cardWidth * PULL_PER_FRAME,
			time: event.timeStamp,
			turn0: turn.current,
			velocity: 0,
			x0: event.clientX,
		};
		setHeld(true);
		event.currentTarget.setPointerCapture(event.pointerId);
	}

	function move(event: PointerEvent<HTMLDivElement>) {
		const current = drag.current;
		if (!current) {
			return;
		}
		const dx = event.clientX - current.x0;
		if (!current.moved && Math.abs(dx) > TAP_SLOP) {
			current.moved = true;
		}
		// Pixels per millisecond, smoothed against the last reading so one
		// jittery frame cannot fake a flick.
		const elapsed = Math.max(1, event.timeStamp - current.time);
		current.velocity =
			(current.velocity + (event.clientX - current.last) / elapsed) / 2;
		current.last = event.clientX;
		current.time = event.timeStamp;
		// The photos go round, so the drag is one to one with no rubber band.
		turn.current = current.turn0 - dx / current.pull;
		paint();
	}

	function up() {
		const current = drag.current;
		if (!current) {
			return;
		}
		drag.current = null;
		setHeld(false);
		if (current.moved) {
			glide(throwTarget(turn.current, current.velocity, current.pull));
			return;
		}
		const rest = Math.round(turn.current);
		if (current.hit === null) {
			glide(rest);
		} else if (current.hit === frontIndex(rest, count)) {
			glide(rest);
			onOpen(current.hit);
		} else {
			glide(rest + stepsToFront(current.hit, rest, count));
		}
	}

	function cancel() {
		if (!drag.current) {
			return;
		}
		drag.current = null;
		setHeld(false);
		glide(Math.round(turn.current));
	}

	function key(event: KeyboardEvent<HTMLDivElement>) {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			onOpen(frontIndex(aim.current, count));
			return;
		}
		const by = keyStep(event.key);
		if (by === 0) {
			return;
		}
		event.preventDefault();
		step(by);
	}

	const photosOnly = !photos.some(isMoving);

	return (
		<div className="un-car-ring" ref={root}>
			{/* biome-ignore lint/a11y/useSemanticElements lint/a11y/noNoninteractiveElementInteractions: the WAI-ARIA carousel pattern, a group of photos (not form fields) that the arrow keys and a drag turn */}
			<div
				aria-label={label}
				aria-roledescription="carousel"
				className="un-car-track"
				data-held={held}
				onKeyDown={key}
				onPointerCancel={cancel}
				onPointerDown={down}
				onPointerMove={move}
				onPointerUp={up}
				role="group"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the carousel takes the focus so the arrow keys can turn it
				tabIndex={0}
			>
				{photos.map((photo, index) => {
					// The resting place before any turn, so the server draws the
					// ring the way the browser will. Later turns write the node
					// directly and this never changes, so React never undoes them.
					const spot = spotOf(index, 0, count);
					return (
						// biome-ignore lint/a11y/useSemanticElements: one slide of the carousel pattern
						<div
							aria-label={`${index + 1} of ${count}`}
							aria-roledescription="slide"
							className="un-car-slot"
							data-photo-index={index}
							key={photo.url}
							ref={(el) => {
								slots.current[index] = el;
							}}
							role="group"
							style={{ transform: slotTransform(spot), zIndex: spot.z }}
						>
							<CarouselCard
								eager={eager && index === 0}
								inRing
								onBroken={() => onBroken?.(photo.url)}
								onMeasure={(ratio) => onMeasure?.(photo.url, ratio)}
								photo={photo}
								playing={inView && !held && !still && index === front}
								ratio={ratios[index] ?? 1}
							/>
						</div>
					);
				})}
			</div>
			{/* Pointer shortcuts on a desktop; the keyboard has the arrow keys. */}
			<button
				aria-label={photosOnly ? "Previous photo" : "Previous"}
				className="un-car-arrow"
				data-side="previous"
				onClick={() => step(-1)}
				tabIndex={-1}
				type="button"
			>
				<ChevronLeft aria-hidden="true" className="size-4" />
			</button>
			<button
				aria-label={photosOnly ? "Next photo" : "Next"}
				className="un-car-arrow"
				data-side="next"
				onClick={() => step(1)}
				tabIndex={-1}
				type="button"
			>
				<ChevronRight aria-hidden="true" className="size-4" />
			</button>
			<div aria-hidden="true" className="un-car-dots">
				{photos.map((photo, index) => (
					<span
						className="un-car-dot"
						data-current={index === front}
						key={photo.url}
					/>
				))}
			</div>
			<p aria-live="polite" className="sr-only">
				{photosOnly ? "Photo " : ""}
				{front + 1} of {count}
			</p>
		</div>
	);
}
