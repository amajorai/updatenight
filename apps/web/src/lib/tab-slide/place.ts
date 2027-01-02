import { listTopScroll, scrollArea, viewTopOf } from "@/src/lib/scroll-area";
import type { StillCopy } from "./copy";

/** Where the parts of a slide are on the page, and the room they move in. */

/** Between the top of the screen and the tabs, when the page goes up. */
const GAP_PX = 12;

export const rowIn = (area: Element | null | undefined) =>
	area?.querySelector<HTMLElement>("[data-tab-row]") ?? null;

export const trackOf = (frame: HTMLElement) =>
	frame.firstElementChild as HTMLElement;

/** The box that cuts off the page at the sides: the page or a dialog. */
export function sidesOf(frame: HTMLElement) {
	const view = frame.closest<HTMLElement>("main, [role=dialog]");
	if (!view) {
		return { left: 0, width: window.innerWidth };
	}
	return {
		left: view.getBoundingClientRect().left + view.clientLeft,
		width: view.clientWidth,
	};
}

/** Lets what is in the frame move from one side of the screen to the other. */
export function widen(frame: HTMLElement) {
	setSides(frame);
	const sides = sidesOf(frame);
	const box = frame.getBoundingClientRect();
	const style = getComputedStyle(frame);
	const before = Math.max(0, box.left - sides.left);
	const after = Math.max(0, sides.left + sides.width - box.right);
	Object.assign(frame.style, {
		marginLeft: `${Number.parseFloat(style.marginLeft) - before}px`,
		marginRight: `${Number.parseFloat(style.marginRight) - after}px`,
		overflowX: "clip",
		paddingLeft: `${Number.parseFloat(style.paddingLeft) + before}px`,
		paddingRight: `${Number.parseFloat(style.paddingRight) + after}px`,
	});
}

function setSides(frame: HTMLElement) {
	Object.assign(frame.style, {
		marginLeft: "",
		marginRight: "",
		overflowX: "",
		paddingLeft: "",
		paddingRight: "",
	});
}

/** The frame as it is when nothing moves. */
export function narrow(frame: HTMLElement) {
	setSides(frame);
	hold(frame, null);
	frame.style.overflowY = "";
	trackOf(frame).style.transform = "";
}

/**
 * Keeps the frame this high, or as high as its tab when null. A longer tab
 * beside it is cut off, or it would lie over the foot of the page.
 */
export function hold(frame: HTMLElement, height: number | null) {
	frame.style.height = height === null ? "" : `${height}px`;
	frame.style.overflowY = "clip";
}

/** How high the frame is by what its tab shows, or by the tab beside it. */
export function heightsOf(frame: HTMLElement) {
	const track = trackOf(frame);
	const beside = track.querySelector<HTMLElement>("[data-tab-beside]");
	const style = getComputedStyle(frame);
	const around =
		Number.parseFloat(style.paddingTop) +
		Number.parseFloat(style.paddingBottom);
	const own = track.offsetHeight + around;
	return {
		beside: beside ? beside.offsetTop + beside.offsetHeight + around : own,
		own,
	};
}

/** Whether one would see the foot of the page go from one height to another. */
export function footMoves(frame: HTMLElement, from: number, to: number) {
	const foot = frame.getBoundingClientRect().top + Math.min(from, to);
	return Math.abs(from - to) >= 1 && foot < window.innerHeight;
}

/** How far the page is below the place where its tabs are in view. */
function aboveTabs(row: HTMLElement) {
	const area = scrollArea(row);
	const scrollTop = area ? area.scrollTop : window.scrollY;
	const top = listTopScroll({
		gap: GAP_PX,
		listTop: row.getBoundingClientRect().top,
		scrollTop,
		viewTop: viewTopOf(area),
	});
	return { area: area ?? window, far: scrollTop - top, top };
}

/** Where the row of tabs is on the screen, null when it is out of view. */
export function rowTopOf(row: HTMLElement | null): number | null {
	if (!row) {
		return null;
	}
	const { top } = row.getBoundingClientRect();
	return top >= viewTopOf(scrollArea(row)) ? top : null;
}

/** How far the page will go up when a tab turns now. */
export function wayUp(row: HTMLElement): number {
	return rowTopOf(row) === null ? aboveTabs(row).far : 0;
}

/**
 * The row of tabs stays where it was on the screen, also when the new page has
 * more or less above it. When it was out of view the page goes up to it.
 */
export function keepRow(row: HTMLElement, before: number | null) {
	const { area, far, top } = aboveTabs(row);
	if (before !== null) {
		const moved = row.getBoundingClientRect().top - before;
		if (Math.abs(moved) >= 1) {
			area.scrollBy({ behavior: "instant", top: moved });
		}
	} else if (far > 0) {
		area.scrollTo({ behavior: "instant", top });
	}
	// A link to another page brings that page to its top right after this.
	const settled = row.getBoundingClientRect().top;
	queueMicrotask(() => {
		const moved = row.getBoundingClientRect().top - settled;
		if (row.isConnected && Math.abs(moved) >= 1) {
			area.scrollBy({ behavior: "instant", top: moved });
		}
	});
}

/**
 * Puts the copy of the old tab beside the new one, just where it was on the
 * screen: the page may have gone up in the meantime. What is then above the
 * tab is cut off, or it would lie over the row of tabs.
 */
export function placeCopy(copy: StillCopy, track: HTMLElement, left: number) {
	const { box, settle, top } = copy;
	Object.assign(box.style, {
		left: `${left}px`,
		position: "absolute",
		top: "0",
		width: "100%",
	});
	track.append(box);
	const first = [...box.children].find(
		(child) => child.getBoundingClientRect().height > 0
	);
	if (first && top !== null) {
		const down = top - first.getBoundingClientRect().top;
		box.style.top = `${down}px`;
		box.style.clipPath = down < 0 ? `inset(${-down}px -100vw 0 -100vw)` : "";
	}
	settle();
}
