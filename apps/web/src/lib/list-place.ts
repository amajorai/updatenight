import type { ListMemory } from "./list-memory";

/** Longest time a list may take to grow tall enough for the old place. */
export const PLACE_WAIT_MS = 1500;

/** What `followListPlace` needs of the page; the browser's in real use. */
export interface PlacePage {
	/** Runs before the next paint; the returned function cancels it. */
	nextFrame: (run: () => void) => () => void;
	now: () => number;
	/** Calls back on each scroll of the list, and on each touch of the page. */
	onReader: (events: { act: () => void; scroll: () => void }) => () => void;
	remember: (memory: ListMemory) => void;
	scrollTo: (top: number) => void;
	/** How far the list is scrolled, or null once the list is gone. */
	top: () => number | null;
}

/**
 * Keeps the reader's place in a list that is on the page in full. Coming
 * back (`memory`), the list scrolls to where they were. The saved view
 * (grid, list) is only known after the first paint, so a list can be too
 * short at first: it tries again on each frame until the place is reached,
 * the reader scrolls or presses on their own, or `PLACE_WAIT_MS` is over.
 * Nothing is saved before that, so a half done return never counts.
 */
export function followListPlace(
	page: PlacePage,
	memory: ListMemory | null
): () => void {
	let returning = memory !== null && memory.top > 0;
	let cancelFrame: (() => void) | null = null;
	const start = page.now();

	const save = () => {
		cancelFrame = null;
		const top = page.top();
		if (!returning && top !== null) {
			page.remember({ pages: 1, top });
		}
	};
	const goBack = () => {
		cancelFrame = null;
		const goal = memory?.top ?? 0;
		if (!returning || page.top() === null) {
			return;
		}
		page.scrollTo(goal);
		const reached = Math.abs((page.top() ?? 0) - goal) <= 1;
		if (reached || page.now() - start >= PLACE_WAIT_MS) {
			returning = false;
			return;
		}
		cancelFrame = page.nextFrame(goBack);
	};

	const stop = page.onReader({
		act: () => {
			if (returning) {
				returning = false;
				cancelFrame?.();
				cancelFrame = null;
			}
		},
		scroll: () => {
			if (!returning) {
				cancelFrame ??= page.nextFrame(save);
			}
		},
	});
	if (returning) {
		goBack();
	} else {
		save();
	}
	return () => {
		stop();
		cancelFrame?.();
	};
}
