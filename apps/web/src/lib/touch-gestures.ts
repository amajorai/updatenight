import { PHONE_QUERY } from "@updatenight/ui/hooks/use-media-query";
import {
	HOLD_MS,
	staysPut,
} from "@/src/components/community/reactions/use-hold";

/**
 * Two gestures for the whole site on a phone, each next to a button that does
 * the same. The pages only mark where they work:
 * - `data-swipe-tabs` on a box: swiping sideways anywhere in it, or on the
 *   page below its tabs, presses the next or the previous tab of the first
 *   row of tabs inside it (a `data-tab-row` or a `role="tablist"`);
 * - `data-hold-menu` on a card: holding it presses its `data-hold-trigger`,
 *   the "..." button, so it opens the same menu.
 */

/** A swipe goes at least this far, mostly sideways, in this time. */
const SWIPE_PX = 56;
const SWIPE_SLOPE = 2;
const SWIPE_MS = 700;

/** iPhones go back with a swipe from the edge of the screen. */
const EDGE_PX = 24;

/** These do something of their own with a finger. */
const OWN_TOUCH =
	"input, textarea, select, video, audio, canvas, iframe, [contenteditable='true'], [role=slider], [role=application]";

/** A hold on these is theirs: the heart lists who liked a post. */
const OWN_HOLD = `${OWN_TOUCH}, button, summary, [role=button]`;

/** 1 for the next tab, -1 for the one before, 0 when it was no swipe. */
export function tabStep(dx: number, dy: number, ms: number): -1 | 0 | 1 {
	const across = Math.abs(dx);
	if (
		across < SWIPE_PX ||
		across < Math.abs(dy) * SWIPE_SLOPE ||
		ms > SWIPE_MS
	) {
		return 0;
	}
	return dx < 0 ? 1 : -1;
}

/**
 * Whether something between the finger and the swipe box moves sideways by
 * itself: a carousel (`touch-action: pan-y`), or a row that scrolls.
 */
function movesSideways(target: Element, area: Element): boolean {
	for (
		let node: Element | null = target;
		node && node !== area;
		node = node.parentElement
	) {
		const style = getComputedStyle(node);
		if (style.touchAction.includes("pan-y") || style.touchAction === "none") {
			return true;
		}
		if (
			node.scrollWidth > node.clientWidth &&
			["auto", "scroll"].includes(style.overflowX)
		) {
			return true;
		}
	}
	return false;
}

/** The first row of tabs in a swipe box. */
const tabRow = (area: Element) =>
	area.querySelector("[data-tab-row], [role=tablist]");

/**
 * The swipe box under a finger, or the page's own one when the finger is
 * below its tabs: a short list leaves the rest of the screen empty.
 */
function areaUnder(target: Element, y: number): Element | null {
	const around = target.closest("[data-swipe-tabs]");
	if (around) {
		return around;
	}
	const area = target.closest("main")?.querySelector("[data-swipe-tabs]");
	const row = area && tabRow(area);
	return row && y > row.getBoundingClientRect().bottom ? area : null;
}

/** The box whose tabs a swipe from here turns. */
function swipeAreaAt(target: Element, x: number, y: number): Element | null {
	const area = areaUnder(target, y);
	const free =
		area &&
		x > EDGE_PX &&
		x < window.innerWidth - EDGE_PX &&
		!target.closest(OWN_TOUCH) &&
		!movesSideways(target, area);
	return free ? area : null;
}

function turnTab(area: Element, step: -1 | 1) {
	const tabs = [
		...(tabRow(area)?.querySelectorAll<HTMLElement>("a[href], [role=tab]") ??
			[]),
	];
	const now = tabs.findIndex((tab) =>
		tab.matches("[aria-current=page], [aria-selected=true]")
	);
	const next = now < 0 ? undefined : tabs[now + step];
	next?.click();
	next?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** The "..." button a hold here presses. */
function holdTriggerAt(target: Element): HTMLElement | null {
	const card = target.closest("[data-hold-menu]");
	if (!card) {
		return null;
	}
	const own = target.closest(OWN_HOLD);
	if (own && card.contains(own)) {
		return null;
	}
	return card.querySelector<HTMLElement>("[data-hold-trigger]");
}

interface Press {
	area: Element | null;
	/** The finger opened a menu: letting go is no tap on what is under it. */
	held: boolean;
	t: number;
	timer: number | undefined;
	x: number;
	y: number;
}

/** Listens on the whole page. Returns what stops it. */
export function watchTouches(): () => void {
	const phone = window.matchMedia(PHONE_QUERY);
	let press: Press | null = null;

	const stop = () => {
		window.clearTimeout(press?.timer);
		press = null;
	};

	const onStart = (event: TouchEvent) => {
		stop();
		const touch = event.touches[0];
		if (
			!(phone.matches && touch && event.target instanceof Element) ||
			event.touches.length > 1
		) {
			return;
		}
		const now: Press = {
			area: swipeAreaAt(event.target, touch.clientX, touch.clientY),
			held: false,
			t: event.timeStamp,
			timer: undefined,
			x: touch.clientX,
			y: touch.clientY,
		};
		press = now;
		const trigger = holdTriggerAt(event.target);
		if (trigger) {
			now.timer = window.setTimeout(() => {
				now.held = true;
				navigator.vibrate?.(10);
				trigger.click();
			}, HOLD_MS);
		}
	};

	const onMove = (event: TouchEvent) => {
		const touch = event.touches[0];
		if (
			press &&
			touch &&
			!staysPut(press, { x: touch.clientX, y: touch.clientY })
		) {
			window.clearTimeout(press.timer);
		}
	};

	const onEnd = (event: TouchEvent) => {
		const done = press;
		const touch = event.changedTouches[0];
		stop();
		if (!(done && touch)) {
			return;
		}
		if (done.held) {
			event.preventDefault();
			return;
		}
		const step = tabStep(
			touch.clientX - done.x,
			touch.clientY - done.y,
			event.timeStamp - done.t
		);
		if (done.area && step !== 0) {
			turnTab(done.area, step);
		}
	};

	// Android's own menu for a long press on a link comes after ours.
	const onContextMenu = (event: Event) => {
		if (press?.held) {
			event.preventDefault();
		}
	};

	const passive = { capture: true, passive: true } as const;
	document.addEventListener("touchstart", onStart, passive);
	document.addEventListener("touchmove", onMove, passive);
	document.addEventListener("touchend", onEnd, {
		capture: true,
		passive: false,
	});
	document.addEventListener("touchcancel", stop, passive);
	document.addEventListener("contextmenu", onContextMenu, true);
	return () => {
		stop();
		document.removeEventListener("touchstart", onStart, true);
		document.removeEventListener("touchmove", onMove, true);
		document.removeEventListener("touchend", onEnd, true);
		document.removeEventListener("touchcancel", stop, true);
		document.removeEventListener("contextmenu", onContextMenu, true);
	};
}
