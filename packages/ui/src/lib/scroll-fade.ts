/**
 * Scroll fade: every box on the page that scrolls gets a soft edge on each
 * side where more content lies, and loses it at the end (updatenighthq/updatenight#279,
 * the look shared with titan.tf and Renown).
 *
 * The fade is a CSS mask on the scrolling box itself (styles/scroll-fade.css),
 * so it works on any background with no colour to keep in step. This file only
 * measures: it finds the boxes that scroll, and sets four lengths on each,
 * `--fade-top`, `--fade-bottom`, `--fade-left` and `--fade-right`, plus the
 * `data-scroll-fade` attribute while the box has more content than room.
 * A box that does not overflow gets no attribute and so no mask at all.
 *
 * One watcher covers the whole page (`startScrollFades`, mounted once by
 * `ScrollFades`): no component has to opt in. A box opts out with the
 * `data-scroll-fade-off` attribute (the page's own scroller does). A box that
 * paints its own card (a fill, a shadow or a border) is left alone: a mask would
 * fade the card's edge with its content. Such a card scrolls an inner box
 * instead, which gets the fade.
 */

/** Fade length on the top and bottom edges, in CSS pixels. */
export const FADE_Y = 24;
/** Fade length on the left and right edges, in CSS pixels. */
export const FADE_X = 32;
/** A fade never takes more than this share of the box on that axis. */
export const FADE_CAP = 0.2;

/** How long each edge's fade is, in CSS pixels; 0 means no fade there. */
export interface FadeEdges {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

/** The scroll numbers of one box, as the DOM reports them. */
export interface ScrollBox {
	clientHeight: number;
	clientWidth: number;
	/** Right to left: the start edge is the right one. */
	rtl: boolean;
	scrollHeight: number;
	scrollLeft: number;
	scrollTop: number;
	scrollWidth: number;
	/** The box scrolls sideways (overflow-x auto or scroll). */
	x: boolean;
	/** The box scrolls up and down (overflow-y auto or scroll). */
	y: boolean;
}

/** Less than this many pixels left to scroll counts as the end. */
const SLACK = 1;

function fadeLength(full: number, size: number): number {
	return Math.round(Math.min(full, size * FADE_CAP));
}

/**
 * The fades of a box: an edge fades only while there is more content past it.
 * Sideways, scrollLeft runs from 0 to minus the overflow in a right to left
 * box, so the distance from the start is its size either way.
 */
export function fadeEdges(box: ScrollBox): FadeEdges {
	const edges: FadeEdges = { bottom: 0, left: 0, right: 0, top: 0 };
	if (box.y) {
		const fade = fadeLength(FADE_Y, box.clientHeight);
		const rest = box.scrollHeight - box.clientHeight - box.scrollTop;
		edges.top = box.scrollTop > SLACK ? fade : 0;
		edges.bottom = rest > SLACK ? fade : 0;
	}
	if (box.x) {
		const fade = fadeLength(FADE_X, box.clientWidth);
		const fromStart = Math.abs(box.scrollLeft);
		const toEnd = box.scrollWidth - box.clientWidth - fromStart;
		const start = fromStart > SLACK ? fade : 0;
		const end = toEnd > SLACK ? fade : 0;
		edges.left = box.rtl ? end : start;
		edges.right = box.rtl ? start : end;
	}
	return edges;
}

/** The axes a box has more content than room on, for `data-scroll-fade`. */
export function overflowAxes(box: ScrollBox): "" | "x" | "xy" | "y" {
	const y = box.y && box.scrollHeight - box.clientHeight > SLACK;
	const x = box.x && box.scrollWidth - box.clientWidth > SLACK;
	if (x && y) {
		return "xy";
	}
	if (x) {
		return "x";
	}
	return y ? "y" : "";
}

/** Overflow values that make a box scroll. */
export function scrolls(overflow: string): boolean {
	return overflow === "auto" || overflow === "scroll";
}

const SLASH_ALPHA = /\/\s*([\d.]+)%?\s*\)$/;
const LEGACY_RGBA = /^rgba\(([^)]*)\)$/;

/**
 * A computed colour is fully see-through: `transparent`, `rgba(0, 0, 0, 0)`
 * or a colour with `/ 0` alpha (`oklch(1 0 0 / 0)`).
 */
export function isClear(color: string): boolean {
	if (color === "transparent" || color === "") {
		return true;
	}
	const slash = color.match(SLASH_ALPHA);
	if (slash) {
		return Number(slash[1]) === 0;
	}
	const legacy = color.match(LEGACY_RGBA);
	const parts = legacy?.[1]?.split(",") ?? [];
	return parts.length === 4 && Number(parts[3]) === 0;
}

/** The parts of a computed style that say whether a box paints a card. */
export interface CardStyle {
	backgroundColor: string;
	backgroundImage: string;
	borderBottomWidth: string;
	borderLeftWidth: string;
	borderRightWidth: string;
	borderTopWidth: string;
	boxShadow: string;
}

/**
 * The box paints its own card: a fill, a picture, a shadow (also a ring) or a
 * border. A mask on it would fade the card's edge, not just its content.
 */
export function paintsCard(style: CardStyle): boolean {
	const border = [
		style.borderTopWidth,
		style.borderRightWidth,
		style.borderBottomWidth,
		style.borderLeftWidth,
	].some((width) => Number.parseFloat(width) > 0);
	return (
		border ||
		!isClear(style.backgroundColor) ||
		style.backgroundImage !== "none" ||
		style.boxShadow !== "none"
	);
}

/**
 * Where to look for boxes that scroll: Tailwind's overflow classes (with any
 * breakpoint), the kit ScrollArea, code blocks, and the few CSS classes that
 * scroll on their own. Each match is checked against its computed style.
 */
export const SCROLL_FADE_SELECTOR = [
	'[class*="overflow-auto"]',
	'[class*="overflow-scroll"]',
	'[class*="overflow-x-auto"]',
	'[class*="overflow-x-scroll"]',
	'[class*="overflow-y-auto"]',
	'[class*="overflow-y-scroll"]',
	'[data-slot="scroll-area-viewport"]',
	"[data-radix-scroll-area-viewport]",
	"pre",
	'[data-streamdown="code-block-body"]',
	".un-lb-thumbs",
].join(",");

/** Opt out of the fade for this box. */
export const SCROLL_FADE_OFF = "data-scroll-fade-off";
/** Set while the box overflows: "x", "y" or "xy". */
export const SCROLL_FADE_ATTR = "data-scroll-fade";

/** Form fields scroll their own text; no fade there. */
const SKIP_TAGS = new Set(["TEXTAREA", "INPUT", "SELECT"]);

interface Tracked {
	rtl: boolean;
	/** Sticky boxes inside, pinned to the top or the bottom edge. */
	stickyBottom: HTMLElement[];
	stickyTop: HTMLElement[];
	/** Children watched for size changes (new content). */
	watched: Set<Element>;
	written: string;
	x: boolean;
	y: boolean;
}

/** One frame's numbers for a box, read before anything is written. */
interface Reading {
	axes: string;
	edges: FadeEdges;
	insetBottom: number;
	insetTop: number;
	scrollbarX: number;
	scrollbarY: number;
}

function stickyHeight(boxes: HTMLElement[]): number {
	let height = 0;
	for (const box of boxes) {
		height = Math.max(height, box.offsetHeight);
	}
	return height;
}

function read(el: HTMLElement, state: Tracked): Reading {
	const box: ScrollBox = {
		clientHeight: el.clientHeight,
		clientWidth: el.clientWidth,
		rtl: state.rtl,
		scrollHeight: el.scrollHeight,
		scrollLeft: el.scrollLeft,
		scrollTop: el.scrollTop,
		scrollWidth: el.scrollWidth,
		x: state.x,
		y: state.y,
	};
	const axes = overflowAxes(box);
	return {
		axes,
		edges: fadeEdges(box),
		insetBottom: axes ? stickyHeight(state.stickyBottom) : 0,
		insetTop: axes ? stickyHeight(state.stickyTop) : 0,
		// A classic scrollbar takes room inside the box; it stays unfaded.
		scrollbarX: Math.max(0, el.offsetHeight - el.clientHeight),
		scrollbarY: Math.max(0, el.offsetWidth - el.clientWidth),
	};
}

function write(el: HTMLElement, state: Tracked, reading: Reading) {
	const { axes, edges } = reading;
	const key = axes
		? `${axes}|${edges.top}|${edges.bottom}|${edges.left}|${edges.right}|${reading.insetTop}|${reading.insetBottom}|${reading.scrollbarX}|${reading.scrollbarY}`
		: "";
	if (key === state.written) {
		return;
	}
	state.written = key;
	if (!axes) {
		el.removeAttribute(SCROLL_FADE_ATTR);
		return;
	}
	const { style } = el;
	style.setProperty("--fade-top", `${edges.top}px`);
	style.setProperty("--fade-bottom", `${edges.bottom}px`);
	style.setProperty("--fade-left", `${edges.left}px`);
	style.setProperty("--fade-right", `${edges.right}px`);
	style.setProperty("--fade-inset-top", `${reading.insetTop}px`);
	style.setProperty("--fade-inset-bottom", `${reading.insetBottom}px`);
	style.setProperty("--fade-scrollbar-x", `${reading.scrollbarX}px`);
	style.setProperty("--fade-scrollbar-y", `${reading.scrollbarY}px`);
	if (el.getAttribute(SCROLL_FADE_ATTR) !== axes) {
		el.setAttribute(SCROLL_FADE_ATTR, axes);
	}
}

/** The nearest box (itself included) the selector would pick up. */
function nearestCandidate(el: Element | null): Element | null {
	return el?.closest(SCROLL_FADE_SELECTOR) ?? null;
}

function findSticky(el: HTMLElement) {
	const top: HTMLElement[] = [];
	const bottom: HTMLElement[] = [];
	for (const node of el.querySelectorAll<HTMLElement>(
		'.sticky, [class*=":sticky"]'
	)) {
		if (nearestCandidate(node.parentElement) !== el) {
			continue;
		}
		const style = getComputedStyle(node);
		if (style.position !== "sticky") {
			continue;
		}
		if (style.top !== "auto") {
			top.push(node);
		} else if (style.bottom !== "auto") {
			bottom.push(node);
		}
	}
	return { bottom, top };
}

/** The box scrolls on at least one axis, and the fade may go on it. */
function scrollAxes(el: HTMLElement, known: boolean) {
	if (SKIP_TAGS.has(el.tagName) || el.hasAttribute(SCROLL_FADE_OFF)) {
		return null;
	}
	const style = getComputedStyle(el);
	const x = scrolls(style.overflowX);
	const y = scrolls(style.overflowY);
	if (!(x || y) || paintsCard(style)) {
		return null;
	}
	// A mask of its own that is not ours: leave it.
	if (!known && style.maskImage !== "none" && style.maskImage !== "") {
		return null;
	}
	return { rtl: style.direction === "rtl", x, y };
}

/**
 * Watch the whole page and keep every scrolling box's fade current. Returns a
 * function that stops watching and takes every fade off.
 */
export function startScrollFades(doc: Document = document): () => void {
	const tracked = new Map<HTMLElement, Tracked>();
	const dirty = new Set<HTMLElement>();
	let frame = 0;
	let rescanTimer: ReturnType<typeof setTimeout> | undefined;

	const flush = () => {
		frame = 0;
		const readings: [HTMLElement, Tracked, Reading][] = [];
		for (const el of dirty) {
			const state = tracked.get(el);
			if (state && el.isConnected) {
				readings.push([el, state, read(el, state)]);
			}
		}
		dirty.clear();
		for (const [el, state, reading] of readings) {
			write(el, state, reading);
		}
	};
	const schedule = (el: HTMLElement) => {
		dirty.add(el);
		if (!frame) {
			frame = requestAnimationFrame(flush);
		}
	};

	const resizes = new ResizeObserver((entries) => {
		for (const entry of entries) {
			const target = entry.target as HTMLElement;
			const owner = tracked.has(target) ? target : target.parentElement;
			if (owner && tracked.has(owner)) {
				schedule(owner);
			}
		}
	});

	const untrack = (el: HTMLElement, state: Tracked) => {
		resizes.unobserve(el);
		for (const child of state.watched) {
			resizes.unobserve(child);
		}
		tracked.delete(el);
		el.removeAttribute(SCROLL_FADE_ATTR);
	};

	const watchChildren = (el: HTMLElement, state: Tracked) => {
		for (const child of state.watched) {
			if (child.parentElement !== el) {
				resizes.unobserve(child);
				state.watched.delete(child);
			}
		}
		for (const child of el.children) {
			if (!state.watched.has(child)) {
				state.watched.add(child);
				resizes.observe(child);
			}
		}
	};

	const track = (
		el: HTMLElement,
		axes: NonNullable<ReturnType<typeof scrollAxes>>,
		known: Tracked | undefined
	) => {
		const sticky = axes.y ? findSticky(el) : { bottom: [], top: [] };
		const state: Tracked = known ?? {
			rtl: axes.rtl,
			stickyBottom: [],
			stickyTop: [],
			watched: new Set(),
			written: "",
			x: axes.x,
			y: axes.y,
		};
		state.rtl = axes.rtl;
		state.x = axes.x;
		state.y = axes.y;
		state.stickyTop = sticky.top;
		state.stickyBottom = sticky.bottom;
		if (!known) {
			tracked.set(el, state);
			resizes.observe(el);
		}
		watchChildren(el, state);
		schedule(el);
	};

	const rescan = () => {
		rescanTimer = undefined;
		const seen = new Set<HTMLElement>();
		for (const el of doc.querySelectorAll<HTMLElement>(SCROLL_FADE_SELECTOR)) {
			const known = tracked.get(el);
			const axes = scrollAxes(el, Boolean(known));
			if (axes) {
				seen.add(el);
				track(el, axes, known);
			} else if (known) {
				untrack(el, known);
			}
		}
		for (const [el, state] of tracked) {
			if (!seen.has(el)) {
				untrack(el, state);
			}
		}
	};
	const queueRescan = () => {
		rescanTimer ??= setTimeout(rescan, 150);
	};

	const onScroll = (event: Event) => {
		const target = event.target;
		if (target instanceof HTMLElement && tracked.has(target)) {
			schedule(target);
		}
	};

	const mutations = new MutationObserver(queueRescan);
	mutations.observe(doc.body, {
		attributeFilter: ["class", "hidden", "open", SCROLL_FADE_OFF],
		attributes: true,
		childList: true,
		subtree: true,
	});
	doc.addEventListener("scroll", onScroll, { capture: true, passive: true });
	const view = doc.defaultView;
	view?.addEventListener("resize", queueRescan, { passive: true });
	rescan();

	return () => {
		mutations.disconnect();
		resizes.disconnect();
		doc.removeEventListener("scroll", onScroll, { capture: true });
		view?.removeEventListener("resize", queueRescan);
		if (frame) {
			cancelAnimationFrame(frame);
		}
		clearTimeout(rescanTimer);
		for (const el of tracked.keys()) {
			el.removeAttribute(SCROLL_FADE_ATTR);
		}
		tracked.clear();
	};
}
