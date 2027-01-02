import { quiet } from "./copy";
import { type MarkPlace, scrollToMiddle } from "./numbers";

/**
 * The mark on the active tab while it moves. Tabs differ: some wear the
 * mark themselves, one row has a pill behind them, one a line under them. So
 * for as long as it moves every tab gets the quiet look, and a layer on top
 * holds all the tabs in the active look and shows only the part where the
 * mark is. The words change colour just where the mark passes over them.
 */

/** A line stands this far under its tab (packages/ui tabs, `line`). */
const LINE_REACH = 4;
const LINE_PX = 2;

interface Look {
	back: string;
	/** The mark is a line under the tab in this colour, not a pill. */
	line: string | null;
	offBack: string;
	offWords: string;
	radius: string;
	words: string;
}

export interface Mark {
	close: () => void;
	look: Look;
	/** Where it is now. */
	now: () => MarkPlace;
	place: (at: MarkPlace) => void;
	/** Where it stands on a tab, with that tab in the middle of the row. */
	placeOf: (value: string) => MarkPlace | null;
	row: HTMLElement;
}

export const tabsIn = (row: Element): HTMLElement[] => [
	...row.querySelectorAll<HTMLElement>("[data-tab]"),
];

export const isActive = (tab: Element) =>
	tab.matches("[aria-current=page], [aria-current=true], [aria-selected=true]");

const isClear = (colour: string) =>
	colour === "transparent" || colour === "rgba(0, 0, 0, 0)";

function lookOf(row: HTMLElement, active: HTMLElement): Look {
	const on = getComputedStyle(active);
	const other = tabsIn(row).find((tab) => tab !== active);
	const off = other ? getComputedStyle(other) : on;
	const pill = row.querySelector(".un-tabs-pill");
	const back =
		isClear(on.backgroundColor) && pill
			? getComputedStyle(pill).backgroundColor
			: on.backgroundColor;
	return {
		back,
		line: isClear(back)
			? getComputedStyle(active, "::after").backgroundColor
			: null,
		offBack: off.backgroundColor,
		offWords: off.color,
		radius: on.borderTopLeftRadius,
		words: on.color,
	};
}

/** What scrolls the row sideways: the row itself or the box around it. */
function scrollerOf(row: HTMLElement): HTMLElement | null {
	for (const box of [row, row.parentElement]) {
		if (
			box &&
			box.scrollWidth > box.clientWidth &&
			["auto", "scroll"].includes(getComputedStyle(box).overflowX)
		) {
			return box;
		}
	}
	return null;
}

/** Where a tab is in its row, however far the row is scrolled. */
function boxIn(row: HTMLElement, tab: HTMLElement) {
	const around = row.getBoundingClientRect();
	const box = tab.getBoundingClientRect();
	return {
		height: box.height,
		left: box.left - around.left - row.clientLeft + row.scrollLeft,
		top: box.top - around.top - row.clientTop + row.scrollTop,
		width: box.width,
	};
}

/** How far to scroll so that a tab is in the middle of what one sees. */
function middleOf(scroller: HTMLElement | null, tab: HTMLElement): number {
	if (!scroller) {
		return 0;
	}
	const { left, width } = boxIn(scroller, tab);
	return scrollToMiddle({
		content: scroller.scrollWidth,
		left,
		view: scroller.clientWidth,
		width,
	});
}

/** Brings the active tab of a row in view at once. */
export function showActiveTab(row: HTMLElement) {
	const scroller = scrollerOf(row);
	const active = tabsIn(row).find(isActive);
	if (scroller && active) {
		scroller.scrollLeft = middleOf(scroller, active);
	}
}

/** The colour a row without one of its own stands on. */
function groundOf(row: HTMLElement): string {
	for (let box: Element | null = row; box; box = box.parentElement) {
		const { backgroundColor } = getComputedStyle(box);
		if (!isClear(backgroundColor)) {
			return backgroundColor;
		}
	}
	return "var(--background)";
}

/** The tabs in the active look, each just over its own. */
function layerOf(
	row: HTMLElement,
	look: Look,
	size: { height: number; width: number }
): HTMLElement {
	const layer = document.createElement("div");
	layer.dataset.tabMark = "";
	layer.setAttribute("aria-hidden", "true");
	layer.style.background = look.line ? groundOf(row) : look.back;
	layer.style.height = `${size.height}px`;
	layer.style.width = `${size.width}px`;
	for (const tab of tabsIn(row)) {
		const box = boxIn(row, tab);
		const copy = tab.cloneNode(true) as HTMLElement;
		quiet(copy);
		for (const name of ["role", "aria-current", "aria-selected", "tabindex"]) {
			copy.removeAttribute(name);
		}
		Object.assign(copy.style, {
			background: "none",
			color: look.words,
			height: `${box.height}px`,
			left: `${box.left}px`,
			margin: "0",
			position: "absolute",
			top: `${box.top}px`,
			width: `${box.width}px`,
		});
		copy.dataset.inMark = "";
		layer.append(copy);
		if (look.line) {
			const line = document.createElement("span");
			Object.assign(line.style, {
				background: look.line,
				height: `${LINE_PX}px`,
				left: "0",
				position: "absolute",
				right: "0",
				top: `${box.top + box.height + LINE_REACH - LINE_PX}px`,
			});
			layer.append(line);
		}
	}
	return layer;
}

/**
 * Takes the mark of a row off its tab so that it can move. `known` is how
 * this row looked a moment ago, on the page that is now gone.
 */
export function openMark(row: HTMLElement, known?: Look): Mark | null {
	const active = tabsIn(row).find(isActive);
	if (!active) {
		return null;
	}
	const look = known ?? lookOf(row, active);
	const scroller = scrollerOf(row);
	const tail = look.line ? LINE_REACH : 0;
	const wasStatic = getComputedStyle(row).position === "static";
	if (wasStatic) {
		row.style.position = "relative";
	}
	const size = {
		height: Math.max(
			row.clientHeight,
			...tabsIn(row).map((tab) => {
				const box = boxIn(row, tab);
				return box.top + box.height + tail;
			})
		),
		width: row.scrollWidth,
	};
	const layer = layerOf(row, look, size);
	row.style.setProperty("--tab-off-back", look.offBack);
	row.style.setProperty("--tab-off-words", look.offWords);
	row.dataset.sliding = "on";
	row.append(layer);

	let now: MarkPlace = {
		...boxIn(row, active),
		scroll: scroller?.scrollLeft ?? 0,
	};
	const place = (at: MarkPlace) => {
		now = at;
		const right = size.width - at.left - at.width;
		const bottom = size.height - at.top - at.height - tail;
		layer.style.clipPath = `inset(${at.top}px ${right}px ${bottom}px ${at.left}px round ${look.line ? "0px" : look.radius})`;
		if (scroller) {
			scroller.scrollLeft = at.scroll;
		}
	};
	place(now);

	return {
		close: () => {
			layer.remove();
			if (wasStatic) {
				row.style.position = "";
			}
			row.style.removeProperty("--tab-off-back");
			row.style.removeProperty("--tab-off-words");
			// The tab takes its mark back in one step, with no fade of its own.
			row.dataset.sliding = "end";
			requestAnimationFrame(() =>
				requestAnimationFrame(() => {
					if (row.dataset.sliding === "end") {
						delete row.dataset.sliding;
					}
				})
			);
		},
		look,
		now: () => now,
		place,
		placeOf: (value) => {
			const tab = tabsIn(row).find((one) => one.dataset.tab === value);
			return tab
				? { ...boxIn(row, tab), scroll: middleOf(scroller, tab) }
				: null;
		},
		row,
	};
}
