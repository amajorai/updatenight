"use client";

import { FLOAT_BOTTOM_PAD } from "@updatenight/ui/lib/floating-sheet";
import { cn } from "@updatenight/ui/lib/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { KEYBOARD_MIN_INSET } from "./reply-float";
import {
	dragHeight,
	type SheetSnap,
	settleSheet,
	sheetHeights,
} from "./reply-thread-model";

/** The sheet's slide, as long as the iOS one; it leaves a little faster. */
const SLIDE_MS = 320;
const CLOSE_MS = 240;
const SLIDE_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

/** The list fades out at its top and bottom edges instead of a divider line. */
const EDGE_FADE =
	"linear-gradient(to bottom, transparent, #000 16px, #000 calc(100% - 16px), transparent)";

interface Viewport {
	height: number;
	/** How much of the page the on-screen keyboard covers. */
	keyboard: number;
	top: number;
}

function readViewport(): Viewport {
	const visual = window.visualViewport;
	if (!visual) {
		return { height: window.innerHeight, keyboard: 0, top: 0 };
	}
	const covered = window.innerHeight - visual.height - visual.offsetTop;
	return {
		height: visual.height,
		// Less than a keyboard is the browser's own bar coming and going.
		keyboard: covered >= KEYBOARD_MIN_INSET ? covered : 0,
		top: visual.offsetTop,
	};
}

/**
 * The part of the screen the person can see. On a phone the keyboard covers
 * the bottom of the page without resizing it, so the sheet fits itself to
 * this instead, and its box stays above the keys.
 */
function useVisibleViewport(): Viewport {
	const [viewport, setViewport] = useState(readViewport);
	useEffect(() => {
		const visual = window.visualViewport;
		const update = () => setViewport(readViewport());
		visual?.addEventListener("resize", update);
		visual?.addEventListener("scroll", update);
		window.addEventListener("resize", update);
		return () => {
			visual?.removeEventListener("resize", update);
			visual?.removeEventListener("scroll", update);
			window.removeEventListener("resize", update);
		};
	}, []);
	return viewport;
}

/**
 * Whether a finger on the list moves the sheet or scrolls the list, once it
 * has moved enough to tell: down from the list's start, or up while the
 * sheet is at half, moves the sheet. Null until then.
 */
function listGesture({
	dx,
	dy,
	scrollTop,
	snap,
}: {
	dx: number;
	dy: number;
	scrollTop: number;
	snap: SheetSnap;
}): "list" | "sheet" | null {
	if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) {
		return null;
	}
	if (Math.abs(dy) <= Math.abs(dx)) {
		return "list";
	}
	const pullDown = dy > 0 && scrollTop <= 0;
	const growUp = dy < 0 && snap === "half";
	return pullDown || growUp ? "sheet" : "list";
}

interface Drag {
	height: number;
	lastT: number;
	lastY: number;
	startY: number;
	velocity: number;
}

/**
 * A sheet that slides up over the page, as Instagram's comments do. It rests
 * at half or nearly full height; dragging its top, or pulling the list down
 * from its start, moves it, and a pull well below half closes it, as do a
 * tap outside it and Escape. The footer is pinned at the bottom of the sheet
 * and so stays above the on-screen keyboard. The page under it keeps its
 * place, because nothing in the page moves.
 */
export function BottomSheet({
	children,
	footer,
	label,
	onClose,
	title,
}: {
	children: React.ReactNode;
	footer: React.ReactNode;
	label: string;
	onClose: () => void;
	title: React.ReactNode;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const grip = useRef<HTMLButtonElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const viewport = useVisibleViewport();
	const heights = sheetHeights(viewport.height);
	const [snap, setSnap] = useState<SheetSnap>("half");
	const [shown, setShown] = useState(false);
	const [dragged, setDragged] = useState<number | null>(null);
	const drag = useRef<Drag | null>(null);
	const closing = useRef(false);

	// While typing, the sheet takes the whole visible screen, as Instagram's.
	const resting = viewport.keyboard > 0 ? heights.full : heights[snap];
	const height = dragged ?? resting;
	const live = useRef({ height, heights, snap });
	live.current = { height, heights, snap };

	const close = useCallback(() => {
		if (closing.current) {
			return;
		}
		closing.current = true;
		if (document.activeElement instanceof HTMLElement) {
			document.activeElement.blur();
		}
		setDragged(null);
		setShown(false);
		const reduced = window.matchMedia(
			"(prefers-reduced-motion: reduce)"
		).matches;
		setTimeout(
			() => {
				dialog.current?.close();
				onClose();
			},
			reduced ? 0 : CLOSE_MS
		);
	}, [onClose]);

	useEffect(() => {
		const element = dialog.current;
		if (!element) {
			return;
		}
		element.showModal();
		// The grip takes the focus, so the keyboard does not jump up on open.
		grip.current?.focus({ preventScroll: true });
		const frame = requestAnimationFrame(() => setShown(true));
		return () => {
			cancelAnimationFrame(frame);
			if (element.open) {
				element.close();
			}
		};
	}, []);

	const begin = useCallback((y: number) => {
		drag.current = {
			height: live.current.height,
			lastT: performance.now(),
			lastY: y,
			startY: y,
			velocity: 0,
		};
	}, []);

	const move = useCallback((y: number) => {
		const current = drag.current;
		if (!current) {
			return;
		}
		const now = performance.now();
		const elapsed = Math.max(1, now - current.lastT);
		// Smoothed, so one jittery frame does not decide the flick.
		current.velocity =
			current.velocity * 0.6 + ((y - current.lastY) / elapsed) * 0.4;
		current.lastT = now;
		current.lastY = y;
		setDragged(
			dragHeight(current.height, y - current.startY, live.current.heights.full)
		);
	}, []);

	const end = useCallback(() => {
		const current = drag.current;
		drag.current = null;
		setDragged(null);
		// A tap is not a drag; the sheet stays where it rests.
		if (!current || Math.abs(current.lastY - current.startY) < 4) {
			return;
		}
		const next = settleSheet({
			...live.current.heights,
			height: live.current.height,
			velocity: current.velocity,
		});
		setDragged(null);
		if (next === "closed") {
			close();
			return;
		}
		if (next === "half" && document.activeElement instanceof HTMLElement) {
			// Pulled down while typing: the keyboard goes, as on Instagram.
			document.activeElement.blur();
		}
		setSnap(next);
	}, [close]);

	// Pulling the list down from its start moves the sheet; at half height,
	// pushing it up grows the sheet before the list scrolls. The listeners
	// are not passive, so the sheet can keep the page from scrolling too.
	useEffect(() => {
		const element = list.current;
		if (!element) {
			return;
		}
		let start: { x: number; y: number } | null = null;
		let mode: "list" | "sheet" | null = null;
		const onStart = (event: TouchEvent) => {
			const touch = event.touches[0];
			start = touch ? { x: touch.clientX, y: touch.clientY } : null;
			mode = null;
		};
		const onMove = (event: TouchEvent) => {
			const touch = event.touches[0];
			if (!(start && touch)) {
				return;
			}
			const dx = touch.clientX - start.x;
			const dy = touch.clientY - start.y;
			if (mode === null) {
				mode = listGesture({
					dx,
					dy,
					scrollTop: element.scrollTop,
					snap: live.current.snap,
				});
				if (mode === "sheet") {
					begin(start.y);
				}
			}
			if (mode === "sheet") {
				event.preventDefault();
				move(touch.clientY);
			}
		};
		const onEnd = () => {
			if (mode === "sheet") {
				end();
			}
			start = null;
			mode = null;
		};
		element.addEventListener("touchstart", onStart, { passive: true });
		element.addEventListener("touchmove", onMove, { passive: false });
		element.addEventListener("touchend", onEnd);
		element.addEventListener("touchcancel", onEnd);
		return () => {
			element.removeEventListener("touchstart", onStart);
			element.removeEventListener("touchmove", onMove);
			element.removeEventListener("touchend", onEnd);
			element.removeEventListener("touchcancel", onEnd);
		};
	}, [begin, end, move]);

	const dragging = dragged !== null;
	const slideMs = shown ? SLIDE_MS : CLOSE_MS;
	const transition = dragging
		? "none"
		: `height ${slideMs}ms ${SLIDE_EASE}, transform ${slideMs}ms ${SLIDE_EASE}`;
	const fade = shown ? Math.min(1, height / Math.max(1, heights.half)) : 0;

	return (
		<dialog
			aria-label={label}
			className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden border-0 bg-transparent p-0 text-foreground backdrop:bg-transparent"
			onCancel={(event) => {
				event.preventDefault();
				close();
			}}
			onClose={() => {
				// Closed by the browser itself, as a second Escape can do. A close
				// queued by an unmount that React then undid (Strict Mode mounts
				// twice) lands while the sheet is open again, and is ignored.
				if (!(closing.current || dialog.current?.open)) {
					closing.current = true;
					onClose();
				}
			}}
			ref={dialog}
		>
			<div
				aria-hidden="true"
				className="absolute inset-0 bg-black/40"
				onClick={close}
				style={{
					opacity: fade,
					transition: dragging ? "none" : `opacity ${slideMs}ms ${SLIDE_EASE}`,
				}}
			/>
			<div
				className={cn(
					"pointer-events-none fixed inset-x-0 flex flex-col justify-end",
					// It floats as a card; above the keyboard it needs no home-bar gap.
					viewport.keyboard > 0 ? "px-2 pb-2 sm:px-3 sm:pb-3" : FLOAT_BOTTOM_PAD
				)}
				style={{ height: viewport.height, top: viewport.top }}
			>
				<section
					className="pointer-events-auto relative mx-auto flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-popover text-popover-foreground shadow-[0_-12px_40px_-16px_rgb(0_0_0/0.35)] motion-reduce:transition-none!"
					style={{
						height,
						transform: shown
							? "none"
							: "translateY(calc(100% + 1rem + env(safe-area-inset-bottom)))",
						transition,
					}}
				>
					<header
						className="shrink-0 cursor-grab touch-none select-none pt-2 pb-3 active:cursor-grabbing"
						onPointerCancel={end}
						onPointerDown={(event) => begin(event.clientY)}
						onPointerMove={(event) => {
							const current = drag.current;
							if (!current) {
								return;
							}
							// Held only once it moves, so a tap on the grip stays a click.
							if (
								!event.currentTarget.hasPointerCapture(event.pointerId) &&
								Math.abs(event.clientY - current.startY) > 4
							) {
								event.currentTarget.setPointerCapture(event.pointerId);
							}
							move(event.clientY);
						}}
						onPointerUp={end}
					>
						<button
							aria-label={
								snap === "full" ? "Make replies smaller" : "Show more replies"
							}
							className="mx-auto flex h-6 w-16 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
							onClick={() => setSnap(snap === "full" ? "half" : "full")}
							ref={grip}
							type="button"
						>
							<span className="h-1 w-10 rounded-full bg-foreground/20" />
						</button>
						<h2 className="text-center font-semibold text-[15px]">{title}</h2>
						<button
							className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:right-4 focus:rounded-full focus:px-3 focus:py-1 focus:text-[13px] focus:ring-2 focus:ring-ring"
							onClick={close}
							type="button"
						>
							Close
						</button>
					</header>
					<div
						className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-4"
						ref={list}
						style={{ maskImage: EDGE_FADE, WebkitMaskImage: EDGE_FADE }}
					>
						{children}
					</div>
					<div
						className={cn(
							"shrink-0 bg-popover px-3 pt-1.5",
							viewport.keyboard > 0 ? "pb-2.5" : "pb-3"
						)}
						onFocusCapture={() => setSnap("full")}
					>
						{footer}
					</div>
				</section>
			</div>
		</dialog>
	);
}
