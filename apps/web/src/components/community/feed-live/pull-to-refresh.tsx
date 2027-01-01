"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
	PULL_THRESHOLD,
	pullDistance,
	pullIntent,
	pullReady,
} from "@/src/lib/feed-live";

/** Where the circle rests while hidden: its own height above the feed. */
const HIDDEN_OFFSET = 40;

interface PullHandlers {
	/** Whether a pull may start now. */
	canStart: () => boolean;
	/** The spinner distance while the finger is down, or 0 once it is let go. */
	onPull: (distance: number, dragging: boolean) => void;
	/** Let go past the threshold. */
	onRelease: () => void;
}

/**
 * Watches touches on the scroll area for a pull down from its very top. The
 * listeners are passive, so they never hold up or cancel a scroll; a touch
 * that turns out to be a scroll or a sideways swipe is left alone.
 * Returns the function that stops watching.
 */
function watchPull(area: HTMLElement, handlers: PullHandlers): () => void {
	let start: { x: number; y: number } | null = null;
	let pulling = false;
	let distance = 0;

	const stop = () => {
		start = null;
		pulling = false;
		distance = 0;
		handlers.onPull(0, false);
	};

	const onStart = (event: TouchEvent) => {
		const touch = event.touches[0];
		const free =
			event.touches.length === 1 && area.scrollTop <= 0 && handlers.canStart();
		start = free && touch ? { x: touch.clientX, y: touch.clientY } : null;
		pulling = false;
		distance = 0;
	};

	// Before the finger has gone far enough to tell, nothing moves.
	const decide = (dx: number, dy: number) => {
		const intent = pullIntent(dx, dy);
		if (intent === "other") {
			start = null;
		}
		pulling = intent === "pull";
		return pulling;
	};

	const onMove = (event: TouchEvent) => {
		const touch = event.touches[0];
		if (!(start && touch)) {
			return;
		}
		if (area.scrollTop > 0) {
			// The feed scrolled after all: leave the gesture to it.
			stop();
			return;
		}
		const dy = touch.clientY - start.y;
		if (!(pulling || decide(touch.clientX - start.x, dy))) {
			return;
		}
		const next = pullDistance(dy);
		if (pullReady(next) && !pullReady(distance)) {
			navigator.vibrate?.(10);
		}
		distance = next;
		handlers.onPull(next, true);
	};

	const onEnd = () => {
		const ready = pulling && pullReady(distance);
		stop();
		if (ready) {
			handlers.onRelease();
		}
	};

	const passive = { passive: true } as const;
	area.addEventListener("touchstart", onStart, passive);
	area.addEventListener("touchmove", onMove, passive);
	area.addEventListener("touchend", onEnd, passive);
	area.addEventListener("touchcancel", stop, passive);
	return () => {
		area.removeEventListener("touchstart", onStart);
		area.removeEventListener("touchmove", onMove);
		area.removeEventListener("touchend", onEnd);
		area.removeEventListener("touchcancel", stop);
	};
}

/**
 * Pull the feed or another list down from its very top to load it again, on
 * touch screens. A small circle follows the finger at half its pace; let go
 * once it has come PULL_THRESHOLD px down to refresh. While it is shown, the
 * page's scroll area does not hand the overscroll on, so the browser's own
 * pull to refresh never reloads the whole page.
 */
export function PullToRefresh({
	disabled = false,
	onRefresh,
	what,
}: {
	/** No pull while the sort is switching. */
	disabled?: boolean;
	onRefresh: () => Promise<void>;
	/** What loads again, for screen readers: "the feed". */
	what: string;
}) {
	const anchor = useRef<HTMLDivElement>(null);
	const [pull, setPull] = useState(0);
	const [dragging, setDragging] = useState(false);
	const [refreshing, setRefreshing] = useState(false);
	const refresh = useRef(onRefresh);
	const blocked = useRef(disabled);

	useEffect(() => {
		refresh.current = onRefresh;
		blocked.current = disabled || refreshing;
	}, [disabled, onRefresh, refreshing]);

	useEffect(() => {
		const area = anchor.current?.closest("main");
		if (!(area && window.matchMedia("(pointer: coarse)").matches)) {
			return;
		}
		const before = area.style.overscrollBehaviorY;
		area.style.overscrollBehaviorY = "contain";
		const unwatch = watchPull(area, {
			// A comment sheet or any other open dialog keeps the gesture.
			canStart: () =>
				!(blocked.current || document.querySelector("dialog[open]")),
			onPull: (distance, down) => {
				setPull(distance);
				setDragging(down);
			},
			onRelease: () => {
				blocked.current = true;
				setRefreshing(true);
				setPull(PULL_THRESHOLD);
				refresh.current().finally(() => {
					setRefreshing(false);
					setPull(0);
				});
			},
		});
		return () => {
			unwatch();
			area.style.overscrollBehaviorY = before;
		};
	}, []);

	return (
		<div
			className="pointer-events-none absolute inset-x-0 top-0 z-30 flex justify-center"
			ref={anchor}
		>
			<span
				aria-hidden="true"
				className={cn(
					"grid size-9 place-items-center rounded-full bg-background text-foreground/70 shadow-black/10 shadow-md ring-1 ring-foreground/10",
					!dragging &&
						"transition-[translate,opacity] duration-200 motion-reduce:transition-none"
				)}
				style={{
					opacity: Math.min(1, pull / PULL_THRESHOLD),
					translate: `0 ${pull - HIDDEN_OFFSET}px`,
				}}
			>
				{refreshing ? (
					<LoaderCircle className="size-4.5 animate-spin motion-reduce:animate-none" />
				) : (
					<RefreshCw
						className="size-4.5"
						style={{ rotate: `${(pull / PULL_THRESHOLD) * 270}deg` }}
					/>
				)}
			</span>
			<span className="sr-only" role="status">
				{refreshing ? `Refreshing ${what}` : ""}
			</span>
		</div>
	);
}
