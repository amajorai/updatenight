"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { type Beside, tabShown } from "@/src/lib/tab-slide/slide";

const FILL = "flex min-h-0 flex-1 flex-col";

/**
 * Around what a row of tabs shows, inside the same `data-swipe-tabs` box. On
 * a phone it moves sideways with a finger or after a tap on a tab, with the
 * other tab beside it; on a wide screen it is a plain box. All the work is in
 * lib/tab-slide.
 */
export function TabSlide({
	children,
	className,
	fill = false,
	name,
	peek,
	value,
}: {
	/** What the chosen tab shows. */
	children: ReactNode;
	className?: string;
	/** It takes the rest of the height of a box that scrolls inside. */
	fill?: boolean;
	/** The same on every page of these tabs, its loading screen too. */
	name: string;
	/** What another tab shows at the moment it is chosen. */
	peek: ReactNode | ((value: string) => ReactNode);
	/** The chosen tab, as in `data-tab`. */
	value: string;
}) {
	const frame = useRef<HTMLDivElement>(null);
	const [beside, setBeside] = useState<Beside | null>(null);

	useLayoutEffect(() => {
		if (frame.current) {
			setBeside(null);
			tabShown(frame.current, {
				name,
				show: (next) => flushSync(() => setBeside(next)),
				value,
			});
		}
	}, [name, value]);

	return (
		<div
			className={cn(fill && FILL, className)}
			data-tab-slide={name}
			ref={frame}
		>
			<div className={cn("relative", fill && FILL)}>
				{children}
				{beside?.from === value && (
					<div
						className={cn("absolute w-full", fill && cn("inset-y-0", FILL))}
						data-tab-beside=""
						inert
						style={{ left: beside.left, top: beside.top }}
					>
						{typeof peek === "function" ? peek(beside.value) : peek}
					</div>
				)}
			</div>
		</div>
	);
}
