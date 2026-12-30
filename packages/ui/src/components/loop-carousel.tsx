"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	type CarouselPlace,
	useLoopCarousel,
} from "@updatenight/ui/hooks/use-loop-carousel";
import { cn } from "@updatenight/ui/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

const arrowClass =
	"absolute top-1/2 z-10 -translate-y-1/2 rounded-full opacity-0 shadow-sm transition-opacity active:-translate-y-1/2! group-hover/row:opacity-100";

/**
 * An endless sideways row of cards with drag to scroll and arrows on hover
 * (the parent needs the `group/row` class). The copies at each end are
 * hidden from assistive tech and the tab order.
 *
 * `renderItem` gets the card and its index in `items` (copies get the index
 * of the card they copy, so a ranked row shows the same number).
 */
export function LoopCarousel<T extends { _id: string }>({
	itemClassName,
	items,
	place,
	renderItem,
}: {
	/** The slot each card sits in (width, shrink). */
	itemClassName?: string;
	items: T[];
	/** Brings a reader who comes back to the card they were at. */
	place?: CarouselPlace;
	renderItem: (item: T, index: number) => ReactNode;
}) {
	const carousel = useLoopCarousel(items, place);
	const offsetBefore = items.length - carousel.clonesBefore.length;
	const clone = (side: "a" | "b", item: T, index: number) => (
		<div
			aria-hidden="true"
			className={itemClassName}
			inert
			key={`clone-${side}-${item._id}`}
		>
			{renderItem(item, index)}
		</div>
	);

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions lint/a11y/noStaticElementInteractions: only mounts the loop copies, the buttons and links inside stay the interactive parts
		<div
			className="relative"
			onFocus={carousel.startLoop}
			onPointerDown={carousel.startLoop}
			onWheel={carousel.onWheel}
		>
			<Button
				aria-label="Scroll left"
				className={cn(arrowClass, "-left-4")}
				onClick={() => carousel.scrollBy("left")}
				size="icon-sm"
				variant="outline"
			>
				<ChevronLeft className="h-4 w-4 text-foreground" />
			</Button>
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions lint/a11y/noStaticElementInteractions: drag-scroll carousel, keyboard nav via child links */}
			<div
				className="flex gap-4 overflow-x-auto pb-3"
				onClickCapture={carousel.onClickCapture}
				onMouseDown={carousel.onMouseDown}
				onScroll={carousel.onScroll}
				ref={carousel.scrollRef}
				style={{ scrollbarWidth: "none", cursor: "grab" }}
			>
				{carousel.clonesBefore.map((item, i) =>
					clone("b", item, offsetBefore + i)
				)}
				{items.map((item, i) => (
					<div className={itemClassName} key={item._id}>
						{renderItem(item, i)}
					</div>
				))}
				{carousel.clonesAfter.map((item, i) => clone("a", item, i))}
			</div>
			<Button
				aria-label="Scroll right"
				className={cn(arrowClass, "-right-4")}
				onClick={() => carousel.scrollBy("right")}
				size="icon-sm"
				variant="outline"
			>
				<ChevronRight className="h-4 w-4 text-foreground" />
			</Button>
		</div>
	);
}
