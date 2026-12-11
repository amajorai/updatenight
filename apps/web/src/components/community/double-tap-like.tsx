"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { Heart } from "lucide-react";
import { useRef, useState } from "react";
import { isDoubleTap } from "./thread/thread-model";

interface Burst {
	id: number;
	x: number;
	y: number;
}

/**
 * Double-tap a post to like it, as on Instagram: a big heart bursts where the
 * finger was. A double tap only ever likes; taking a like back stays on the
 * heart button. Only fingers count, so a mouse can still select words.
 */
export function DoubleTapLike({
	children,
	className,
	disabled = false,
	onLike,
}: {
	children: React.ReactNode;
	className?: string;
	/** A visitor cannot like, so their taps stay plain taps. */
	disabled?: boolean;
	/** Likes the post if it is not liked yet. */
	onLike: () => void;
}) {
	const last = useRef<{ time: number; x: number; y: number } | null>(null);
	const counter = useRef(0);
	const [bursts, setBursts] = useState<Burst[]>([]);

	function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
		if (disabled || event.pointerType !== "touch") {
			return;
		}
		const tap = { time: event.timeStamp, x: event.clientX, y: event.clientY };
		if (!isDoubleTap(last.current, tap)) {
			last.current = tap;
			return;
		}
		last.current = null;
		// A double tap on a link or a button is two taps on it, not a like.
		if ((event.target as Element).closest("a, button")) {
			return;
		}
		const box = event.currentTarget.getBoundingClientRect();
		counter.current += 1;
		const burst = {
			id: counter.current,
			x: tap.x - box.left,
			y: tap.y - box.top,
		};
		setBursts((current) => [...current, burst]);
		onLike();
	}

	return (
		<div
			className={cn("relative touch-manipulation", className)}
			onPointerUp={onPointerUp}
		>
			{children}
			{bursts.map((burst) => (
				<span
					aria-hidden="true"
					className="un-double-like pointer-events-none absolute z-10 text-rose-500"
					key={burst.id}
					onAnimationEnd={() =>
						setBursts((current) => current.filter((b) => b.id !== burst.id))
					}
					style={{ left: burst.x, top: burst.y }}
				>
					<Heart className="size-20 fill-current drop-shadow-[0_6px_18px_rgb(0_0_0/0.25)]" />
				</span>
			))}
		</div>
	);
}
