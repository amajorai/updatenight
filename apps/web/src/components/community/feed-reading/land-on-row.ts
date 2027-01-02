import { scroller, TAKE_OVER, viewTop } from "../feed-live/use-feed-spot";

/** The post stands this far under the top of the view, clear of what floats there. */
const GAP_PX = 72;

/** How long it is held there while pictures above it settle. */
const SETTLE_MS = 1500;

/**
 * Brings the reader to a row at once, without an animation, and puts the
 * keyboard on it. It stays in place while rows above change height, until the
 * reader moves the page.
 */
export function landOnRow(row: HTMLElement) {
	const area = scroller(row);
	// Back may still be holding the reader on another row.
	area.dispatchEvent(new Event(TAKE_OVER));
	const place = () => {
		const off = row.getBoundingClientRect().top - viewTop(area) - GAP_PX;
		if (row.isConnected && Math.abs(off) > 1) {
			area.scrollTop += off;
		}
	};
	place();
	const post = row.querySelector<HTMLElement>("article") ?? row;
	if (!post.hasAttribute("tabindex")) {
		post.tabIndex = -1;
	}
	post.focus({ preventScroll: true });

	const settle = window.setInterval(place, 100);
	const moves = ["wheel", "touchstart", "keydown", "pointerdown"];
	const stop = () => {
		window.clearInterval(settle);
		window.clearTimeout(end);
		for (const name of moves) {
			window.removeEventListener(name, stop, true);
		}
	};
	const end = window.setTimeout(stop, SETTLE_MS);
	for (const name of moves) {
		window.addEventListener(name, stop, { capture: true, passive: true });
	}
}
