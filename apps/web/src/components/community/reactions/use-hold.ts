"use client";

import { type MouseEvent, type PointerEvent, useEffect, useRef } from "react";

/** How long a press takes to be a hold. */
export const HOLD_MS = 400;
/** A press that moves further than this is a scroll or a slip, not a hold. */
export const HOLD_SLIP = 10;

/** Whether the pointer is still where the press began. */
export function staysPut(
	from: { x: number; y: number },
	to: { x: number; y: number }
): boolean {
	return Math.hypot(to.x - from.x, to.y - from.y) <= HOLD_SLIP;
}

/**
 * A button that does one thing on a tap (`onTap`) and another when it is
 * held (`onHold`), with a finger, a pen or the main mouse button. Letting go
 * after a hold is not a tap. A scroll takes the finger over and ends the
 * press. `held` is true from a hold until the next press.
 */
export function useHold({
	onHold,
	onTap,
}: {
	onHold: () => void;
	onTap: () => void;
}) {
	const press = useRef<{ timer: number; x: number; y: number } | null>(null);
	const held = useRef(false);
	const touch = useRef(false);

	function stop() {
		if (press.current) {
			window.clearTimeout(press.current.timer);
			press.current = null;
		}
	}

	useEffect(() => () => window.clearTimeout(press.current?.timer), []);

	return {
		handlers: {
			onClick: (event: MouseEvent) => {
				// The keyboard has no presses of its own: its clicks count none.
				if (held.current && event.detail !== 0) {
					event.preventDefault();
					return;
				}
				onTap();
			},
			onContextMenu: (event: MouseEvent) => {
				// The phone's own menu for a long press; a right click keeps its.
				if (touch.current) {
					event.preventDefault();
				}
			},
			onPointerCancel: () => {
				stop();
				held.current = false;
			},
			onPointerDown: (event: PointerEvent) => {
				stop();
				held.current = false;
				touch.current = event.pointerType !== "mouse";
				if (!event.isPrimary || event.button !== 0) {
					return;
				}
				const timer = window.setTimeout(() => {
					stop();
					held.current = true;
					onHold();
				}, HOLD_MS);
				press.current = { timer, x: event.clientX, y: event.clientY };
			},
			onPointerLeave: stop,
			onPointerMove: (event: PointerEvent) => {
				const from = press.current;
				if (from && !staysPut(from, { x: event.clientX, y: event.clientY })) {
					stop();
				}
			},
			onPointerUp: stop,
		},
		held,
	};
}
