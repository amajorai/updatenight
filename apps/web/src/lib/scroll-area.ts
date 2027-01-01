/** The nearest box that scrolls the element, or null for the window. */
export function scrollArea(element: HTMLElement): HTMLElement | null {
	for (let box = element.parentElement; box; box = box.parentElement) {
		const { overflowY } = getComputedStyle(box);
		if (
			(overflowY === "auto" || overflowY === "scroll") &&
			box.scrollHeight > box.clientHeight
		) {
			return box;
		}
	}
	return null;
}

/** The parts of an IntersectionObserverEntry that `nearsEnd` reads. */
export interface SentinelEntry {
	boundingClientRect: { top: number };
	isIntersecting: boolean;
}

/**
 * The reader is coming up to the end of a list: its sentinel is within the
 * preload margin and still at or below the top of the visible area
 * (`viewTop`, the top of the scroll area, 0 for the window). A reader who
 * has already scrolled past the list, into the footer, gets no new page on
 * their own: scroll anchoring would keep them in the footer while the list
 * grew above them, so it would load page after page. The "More" link under
 * the list stays for them.
 */
export function nearsEnd(entry: SentinelEntry, viewTop = 0): boolean {
	return entry.isIntersecting && entry.boundingClientRect.top >= viewTop;
}

/**
 * Start loading the next page this far before the end of a list. Nothing above
 * the view: a reader who jumped past the list and comes back up has to be seen
 * when the end is in view again, and not only 1200px further up.
 */
const PRELOAD_MARGIN = "0px 0px 1200px";

/**
 * Calls `onNear` as the end of a list comes near, from above or back from the
 * footer. The page scrolls inside its own area, not the window. Watching from
 * that area lets the margin start the next page early; from the window the area
 * clips the margin away. Gives back what stops it.
 */
export function watchListEnd(
	sentinel: HTMLElement,
	onNear: () => void
): () => void {
	const root = scrollArea(sentinel);
	const observer = new IntersectionObserver(
		(entries) => {
			const top = viewTopOf(root);
			if (entries.some((entry) => nearsEnd(entry, top))) {
				onNear();
			}
		},
		// At 1 it reports once more when all of the sentinel is back in view:
		// at 0 its top is still above the view.
		{ root, rootMargin: PRELOAD_MARGIN, threshold: [0, 1] }
	);
	observer.observe(sentinel);
	return () => observer.disconnect();
}

/**
 * Where to scroll so the top of a list (`listTop`, on screen) sits `gap`
 * below the top of the visible area (`viewTop`), from `scrollTop`. Only up
 * by default: a reader above the list stays where they are.
 */
export function listTopScroll({
	gap = 0,
	listTop,
	scrollTop,
	upOnly = true,
	viewTop = 0,
}: {
	gap?: number;
	listTop: number;
	scrollTop: number;
	upOnly?: boolean;
	viewTop?: number;
}): number {
	const target = Math.max(0, scrollTop + listTop - viewTop - gap);
	return upOnly ? Math.min(scrollTop, target) : target;
}

/** The top edge of the visible area of `root`, the window when null. */
export function viewTopOf(root: HTMLElement | null): number {
	return root ? root.getBoundingClientRect().top : 0;
}

/**
 * Up to the top of `list` (the feed tabs, with the new posts under them),
 * smoothly, or at once for people who turn motion off. Banners and cards
 * above the feed stay out of view, so the new posts are what shows. With
 * `upOnly` off it goes down to the list too.
 */
export function scrollToListTop(
	list: HTMLElement,
	{ upOnly = true }: { upOnly?: boolean } = {}
) {
	const area = scrollArea(list);
	const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
		? "instant"
		: "smooth";
	const top = listTopScroll({
		gap: 12,
		listTop: list.getBoundingClientRect().top,
		scrollTop: area ? area.scrollTop : window.scrollY,
		upOnly,
		viewTop: viewTopOf(area),
	});
	(area ?? window).scrollTo({ behavior, top });
}
