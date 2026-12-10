"use client";

import { useEffect, useRef, useState } from "react";
import { SWIPE_REPLY, swipeOffset } from "./reply-thread-model";

/** How long a finger rests on a reply before its actions open. */
const LONG_PRESS_MS = 450;
/** A finger that moves further than this is scrolling, not pressing. */
const PRESS_SLOP = 10;

function buzz() {
	// A short tick where the phone supports it, as Instagram gives one.
	if (typeof navigator !== "undefined" && "vibrate" in navigator) {
		navigator.vibrate(10);
	}
}

/**
 * Touch gestures on a reply, as on Instagram and Threads: hold it to open its
 * actions, or slide it right to answer it. Only fingers count; a mouse keeps
 * the plain buttons. Vertical moves are left to the scrolling list.
 */
export function useReplyGestures({
	enabled,
	onLongPress,
	onSwipe,
}: {
	enabled: boolean;
	onLongPress: () => void;
	onSwipe: () => void;
}) {
	const [offset, setOffset] = useState(0);
	const start = useRef<{ x: number; y: number } | null>(null);
	const axis = useRef<"x" | "y" | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const pressed = useRef(false);
	const armed = useRef(false);

	function clearTimer() {
		if (timer.current) {
			clearTimeout(timer.current);
			timer.current = null;
		}
	}

	// A press still waiting when the reply goes away is dropped.
	useEffect(
		() => () => {
			if (timer.current) {
				clearTimeout(timer.current);
			}
		},
		[]
	);

	function reset() {
		clearTimer();
		start.current = null;
		axis.current = null;
		armed.current = false;
		setOffset(0);
	}

	const handlers = {
		onClickCapture(event: React.MouseEvent) {
			// The lift after a long press is not a tap on a link or button.
			if (pressed.current) {
				event.preventDefault();
				event.stopPropagation();
				pressed.current = false;
			}
		},
		onContextMenu(event: React.MouseEvent) {
			if (start.current || pressed.current) {
				event.preventDefault();
			}
		},
		onPointerCancel: reset,
		onPointerDown(event: React.PointerEvent) {
			if (!enabled || event.pointerType !== "touch") {
				return;
			}
			pressed.current = false;
			start.current = { x: event.clientX, y: event.clientY };
			axis.current = null;
			clearTimer();
			timer.current = setTimeout(() => {
				timer.current = null;
				pressed.current = true;
				buzz();
				onLongPress();
			}, LONG_PRESS_MS);
		},
		onPointerMove(event: React.PointerEvent) {
			const from = start.current;
			if (!from || event.pointerType !== "touch") {
				return;
			}
			const dx = event.clientX - from.x;
			const dy = event.clientY - from.y;
			if (Math.hypot(dx, dy) > PRESS_SLOP) {
				clearTimer();
			}
			if (axis.current === null && Math.max(Math.abs(dx), Math.abs(dy)) > 8) {
				axis.current = dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
			}
			if (axis.current !== "x" || pressed.current) {
				return;
			}
			const next = swipeOffset(dx);
			const past = next >= SWIPE_REPLY;
			if (past && !armed.current) {
				buzz();
			}
			armed.current = past;
			setOffset(next);
		},
		onPointerUp() {
			const answer = axis.current === "x" && armed.current;
			reset();
			if (answer) {
				onSwipe();
			}
		},
	};

	return { armed: offset >= SWIPE_REPLY, handlers, offset };
}
