"use client";

import {
	type DragEvent,
	type MouseEvent,
	type PointerEvent,
	useRef,
	useState,
} from "react";

/** How far a press moves before it is a drag and no longer a click. */
const DRAG_START_PX = 8;
/** How far a drag goes before letting go turns the carousel. */
export const TURN_PX = 48;
/** A quick flick turns it too, even when it is short. */
const FLICK_PX_PER_MS = 0.5;

/** Where a drag never starts: typing, and the step player under a carousel. */
const NO_DRAG =
	"input, textarea, select, [contenteditable='true'], [data-step-player]";

/**
 * Which way a drag turns a carousel: 1 to the next slide, -1 to the one
 * before, 0 to stay. `dx` and `dy` are how far it moved, `ms` how long it took.
 */
export function swipeStep(dx: number, dy: number, ms: number): -1 | 0 | 1 {
	const across = Math.abs(dx);
	if (across <= Math.abs(dy) || across <= DRAG_START_PX) {
		return 0;
	}
	const flick = ms > 0 && across / ms >= FLICK_PX_PER_MS;
	if (across < TURN_PX && !flick) {
		return 0;
	}
	return dx < 0 ? 1 : -1;
}

interface Press {
	id: number;
	t: number;
	x: number;
	y: number;
}

/**
 * Drag or swipe a carousel to the next or the previous slide, with a mouse,
 * a finger or a pen. The slides follow the pointer while it drags, a drag is
 * never a click on the link under it, and an up or down swipe still scrolls
 * the page. Spread `handlers` on the element that takes the drag (give it
 * `touch-pan-y`), and move the slides by `offset` pixels.
 */
export function useSwipeTurn(onTurn: (step: -1 | 1) => void) {
	const press = useRef<Press | null>(null);
	const moved = useRef(false);
	const swallowClick = useRef(false);
	const [offset, setOffset] = useState(0);
	const [dragging, setDragging] = useState(false);

	const stop = () => {
		press.current = null;
		moved.current = false;
		setDragging(false);
		setOffset(0);
	};

	const handlers = {
		onClickCapture: (event: MouseEvent) => {
			if (swallowClick.current) {
				event.preventDefault();
				event.stopPropagation();
				swallowClick.current = false;
			}
		},
		// A link or a picture would start the browser's own drag instead.
		onDragStart: (event: DragEvent) => event.preventDefault(),
		onPointerCancel: stop,
		onPointerDown: (event: PointerEvent<HTMLElement>) => {
			swallowClick.current = false;
			const blocked =
				event.target instanceof Element && event.target.closest(NO_DRAG);
			if ((event.pointerType === "mouse" && event.button !== 0) || blocked) {
				return;
			}
			press.current = {
				id: event.pointerId,
				t: event.timeStamp,
				x: event.clientX,
				y: event.clientY,
			};
		},
		onPointerMove: (event: PointerEvent<HTMLElement>) => {
			const start = press.current;
			if (!start || event.pointerId !== start.id) {
				return;
			}
			const dx = event.clientX - start.x;
			const dy = event.clientY - start.y;
			if (!moved.current) {
				if (Math.abs(dx) < DRAG_START_PX && Math.abs(dy) < DRAG_START_PX) {
					return;
				}
				if (Math.abs(dy) >= Math.abs(dx)) {
					// Up or down: the page scrolls, the carousel stays.
					press.current = null;
					return;
				}
				moved.current = true;
				setDragging(true);
				window.getSelection()?.removeAllRanges();
				try {
					event.currentTarget.setPointerCapture(event.pointerId);
				} catch {
					// The browser may have let go of the pointer already.
				}
			}
			setOffset(dx);
		},
		onPointerUp: (event: PointerEvent<HTMLElement>) => {
			const start = press.current;
			if (!start || event.pointerId !== start.id) {
				return;
			}
			if (moved.current) {
				swallowClick.current = true;
				const step = swipeStep(
					event.clientX - start.x,
					event.clientY - start.y,
					event.timeStamp - start.t
				);
				if (step !== 0) {
					onTurn(step);
				}
			}
			stop();
		},
	};

	return { dragging, handlers, offset };
}
