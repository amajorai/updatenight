"use client";

import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { keyboardBottom, keyboardInset, replyLift } from "../reply-float";

const LIFT_VAR = "--un-reply-lift";
const SCROLLS = /(auto|scroll)/;
/** The height of each dock in view; the page lifts the Ask button and the toasts by the tallest. */
const visibleHeights = new Map<string, number>();

function publishLift() {
	document.documentElement.style.setProperty(
		LIFT_VAR,
		`${replyLift(visibleHeights.values())}px`
	);
}

/**
 * The bottom padding of the nearest scrolling ancestor. A sticky box measures
 * its `bottom` from inside that padding, not from the screen's edge.
 */
function scrollerPadding(element: HTMLElement | null): number {
	let node = element?.parentElement ?? null;
	while (node) {
		const style = getComputedStyle(node);
		if (SCROLLS.test(style.overflowY)) {
			return Number.parseFloat(style.paddingBottom) || 0;
		}
		node = node.parentElement;
	}
	return 0;
}

/** The distance the on-screen keyboard covers, kept up to date. */
function useKeyboardInset(): number {
	const [inset, setInset] = useState(0);
	useEffect(() => {
		const viewport = window.visualViewport;
		if (!viewport) {
			return;
		}
		const update = () =>
			setInset(
				keyboardInset({
					layoutHeight: window.innerHeight,
					viewportHeight: viewport.height,
					viewportOffsetTop: viewport.offsetTop,
				})
			);
		update();
		viewport.addEventListener("resize", update);
		viewport.addEventListener("scroll", update);
		return () => {
			viewport.removeEventListener("resize", update);
			viewport.removeEventListener("scroll", update);
		};
	}, []);
	return inset;
}

/**
 * The phone's reply bar: it sticks to the bottom of the screen, above the
 * tab bar and the home indicator, while the thread runs under it, and rests
 * at the end of the thread once that is in view, so the last reply is never
 * covered. With the on-screen keyboard up it stands on the keyboard.
 */
export function ReplyDock({
	children,
	className,
	id,
}: {
	children: ReactNode;
	className?: string;
	/** One per dock on the page, for the Ask button's lift. */
	id: string;
}) {
	const box = useRef<HTMLDivElement>(null);
	const inset = useKeyboardInset();
	const bottom = keyboardBottom(
		inset,
		inset > 0 ? scrollerPadding(box.current) : 0
	);

	// While the bar is on screen, the Ask button and the toasts stand above it.
	useEffect(() => {
		const element = box.current;
		if (!element) {
			return;
		}
		let inView = false;
		const publish = () => {
			if (inView) {
				visibleHeights.set(id, element.getBoundingClientRect().height);
			} else {
				visibleHeights.delete(id);
			}
			publishLift();
		};
		const seen = new IntersectionObserver(([entry]) => {
			inView = Boolean(
				entry?.isIntersecting && entry.boundingClientRect.height
			);
			publish();
		});
		const sized = new ResizeObserver(publish);
		seen.observe(element);
		sized.observe(element);
		return () => {
			seen.disconnect();
			sized.disconnect();
			visibleHeights.delete(id);
			publishLift();
		};
	}, [id]);

	// Below lg the page's scroll area (main, pb-24) already ends 96px above the
	// screen's edge, and a sticky box measures from there. The tab bar sits at
	// 86px + the safe area, so the bar comes down by the 10px difference to
	// stand on the same line, just above it.
	return (
		<div
			className={cn(
				"sticky bottom-[calc(max(14px,env(safe-area-inset-bottom,0px))-10px)] z-30 mt-4 w-full lg:bottom-6",
				className
			)}
			ref={box}
			style={bottom === null ? undefined : { bottom }}
		>
			{children}
		</div>
	);
}
