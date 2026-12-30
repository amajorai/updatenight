import type React from "react";
import { useLayoutEffect, useRef, useState } from "react";

/** Most cards copied to each end of the row so it scrolls round without a seam. */
const CLONES = 5;
/** The track gap in px (gap-4). */
const GAP = 16;
/** How far one arrow click moves the row, in px. */
const ARROW_STEP = 700;
/** A press that moves less than this many px is a click, not a drag. */
const DRAG_THRESHOLD = 4;
const ANIMATION_MS = 320;

/** Keeps the reader's place in a row; the same object on every render. */
export interface CarouselPlace {
	/** The card to open the row at, 0 for the first, 2.5 for halfway the third. */
	recall: () => number;
	/** Told which card is at the left edge, in the same way, as the row moves. */
	remember: (card: number) => void;
}

/**
 * The card at the left edge of a row scrolled to `scrollLeft`, whose real
 * cards start at `start` and are `width` wide together. 2.5 is halfway the
 * third card.
 */
export function cardAtEdge(
	scrollLeft: number,
	{ count, start, width }: { count: number; start: number; width: number }
): number {
	const cards = ((scrollLeft - start) / width) * count;
	return (Math.round(cards * 100) / 100) % count;
}

/**
 * State and handlers for an endless sideways row of cards: drag to scroll,
 * arrow buttons with an eased scroll, and a few cards copied to each end so
 * the row wraps round.
 *
 * The copies mount on the first press, focus, sideways wheel or sideways
 * scroll on the row, not on load, so a page of many rows hydrates and
 * scrolls past them without the copies and without a forced layout per row.
 */
export function useLoopCarousel<T>(items: T[], place?: CarouselPlace) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const dragging = useRef(false);
	const dragStartX = useRef(0);
	const dragScrollLeft = useRef(0);
	const itemWidth = useRef(0);
	const adjusting = useRef(false);
	const rafId = useRef(0);
	const openAt = useRef(0);
	const edgeCard = useRef(0);
	const [looping, setLooping] = useState(false);
	const cloneCount = looping ? Math.min(CLONES, items.length) : 0;

	// Coming back, the row opens where the reader was: the copies mount at once
	// and the shift below goes on to that card.
	useLayoutEffect(() => {
		openAt.current = place?.recall() ?? 0;
		if (openAt.current > 0) {
			setLooping(true);
		}
	}, [place]);

	// Shift by the copies just added in front, before paint, so the cards in
	// view stay where they are.
	useLayoutEffect(() => {
		if (!cloneCount) {
			return;
		}
		const el = scrollRef.current;
		const first = el?.firstElementChild as HTMLElement | null | undefined;
		if (!(el && first)) {
			return;
		}
		itemWidth.current = first.getBoundingClientRect().width + GAP;
		el.scrollLeft += (cloneCount + openAt.current) * itemWidth.current;
		openAt.current = 0;
	}, [cloneCount]);

	const startLoop = () => {
		if (!looping) {
			setLooping(true);
		}
	};

	const onWheel = (e: React.WheelEvent) => {
		if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
			startLoop();
		}
	};

	/** The scroll range of the real cards, or null before the first measure. */
	const loopBounds = () => {
		const el = scrollRef.current;
		const iw = itemWidth.current;
		if (!(el && iw)) {
			return null;
		}
		return { el, start: cloneCount * iw, width: items.length * iw };
	};

	const onScroll = () => {
		startLoop();
		const bounds = loopBounds();
		if (adjusting.current || !bounds) {
			return;
		}
		const { el, start, width } = bounds;
		let shift = 0;
		if (el.scrollLeft < start) {
			shift = width;
		} else if (el.scrollLeft >= start + width) {
			shift = -width;
		}
		if (shift) {
			adjusting.current = true;
			el.scrollLeft += shift;
			requestAnimationFrame(() => {
				adjusting.current = false;
			});
		}
		const count = items.length;
		const card = cardAtEdge(el.scrollLeft, { count, start, width });
		if (card !== edgeCard.current) {
			edgeCard.current = card;
			place?.remember(card);
		}
	};

	const animateTo = (el: HTMLDivElement, target: number) => {
		cancelAnimationFrame(rafId.current);
		const start = el.scrollLeft;
		const diff = target - start;
		const startTime = performance.now();
		const step = (now: number) => {
			const t = Math.min((now - startTime) / ANIMATION_MS, 1);
			const ease = 1 - (1 - t) ** 3;
			el.scrollLeft = start + diff * ease;
			if (t < 1) {
				rafId.current = requestAnimationFrame(step);
			}
		};
		rafId.current = requestAnimationFrame(step);
	};

	const scrollBy = (dir: "left" | "right") => {
		const bounds = loopBounds();
		if (!bounds) {
			return;
		}
		const { el, start, width } = bounds;
		let target = el.scrollLeft + (dir === "left" ? -ARROW_STEP : ARROW_STEP);
		if (target < start) {
			target += width;
		} else if (target >= start + width) {
			target -= width;
		}
		animateTo(el, target);
	};

	const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
		const el = scrollRef.current;
		if (!el) {
			return;
		}
		cancelAnimationFrame(rafId.current);
		dragging.current = false;
		dragStartX.current = e.clientX;
		dragScrollLeft.current = el.scrollLeft;
		el.style.cursor = "grabbing";
		el.style.userSelect = "none";

		const onMouseMove = (ev: MouseEvent) => {
			const dx = ev.clientX - dragStartX.current;
			if (Math.abs(dx) > DRAG_THRESHOLD) {
				dragging.current = true;
				el.scrollLeft = dragScrollLeft.current - dx;
			}
		};

		const onMouseUp = () => {
			el.style.cursor = "grab";
			el.style.userSelect = "";
			document.removeEventListener("mousemove", onMouseMove);
			document.removeEventListener("mouseup", onMouseUp);
		};

		document.addEventListener("mousemove", onMouseMove);
		document.addEventListener("mouseup", onMouseUp);
	};

	/** Swallows the click that ends a drag so the card under it does not open. */
	const onClickCapture = (e: React.MouseEvent) => {
		if (dragging.current) {
			e.preventDefault();
			e.stopPropagation();
		}
	};

	return {
		clonesAfter: items.slice(0, cloneCount),
		clonesBefore: cloneCount ? items.slice(-cloneCount) : [],
		onClickCapture,
		onMouseDown,
		onScroll,
		onWheel,
		scrollBy,
		scrollRef,
		startLoop,
	};
}
