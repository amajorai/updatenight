import { PHONE_QUERY } from "@updatenight/ui/hooks/use-media-query";
import {
	HOLD_MS,
	staysPut,
} from "@/src/components/community/reactions/use-hold";
import { axisOf, type Spot, speedAt } from "./tab-slide/numbers";
import { type Drag, onTabTap, startDrag } from "./tab-slide/slide";

/**
 * Two gestures for the whole site on a phone, each next to a button that does
 * the same. The pages only mark where they work:
 * - `data-swipe-tabs` on a box: pulling sideways anywhere in it, or on the
 *   page below its tabs, turns to the next or the previous tab of the first
 *   `data-tab-row` inside it, and what the tabs show moves along with the
 *   finger (see lib/tab-slide/slide.ts);
 * - `data-hold-menu` on a card: holding it presses its `data-hold-trigger`,
 *   the "..." button, so it opens the same menu.
 */

/** iPhones go back with a swipe from the edge of the screen. */
const EDGE_PX = 24;

/** These do something of their own with a finger. */
const OWN_TOUCH =
	"input, textarea, select, video, audio, canvas, iframe, [contenteditable='true'], [role=slider], [role=application]";

/** A hold on these is theirs: the heart lists who liked a post. */
const OWN_HOLD = `${OWN_TOUCH}, button, summary, [role=button]`;

/**
 * Whether something between the finger and the swipe box moves sideways by
 * itself: a carousel (`touch-action: pan-y`), or a row that scrolls.
 */
function movesSideways(target: Element, area: Element): boolean {
	for (
		let node: Element | null = target;
		node && node !== area && node.tagName !== "MAIN";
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
	const row = area?.querySelector("[data-tab-row]");
	return area && row && y > row.getBoundingClientRect().bottom ? area : null;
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
	/** Which way the finger went, once it is clear. */
	axis: "x" | "y" | null;
	drag: Drag | null;
	/** Where the finger was when it became a swipe. */
	from: number;
	/** The finger opened a menu: letting go is no tap on what is under it. */
	held: boolean;
	timer: number | undefined;
	trail: Spot[];
	x: number;
	y: number;
}

/** Listens on the whole page. Returns what stops it. */
export function watchTouches(): () => void {
	const phone = window.matchMedia(PHONE_QUERY);
	let press: Press | null = null;
	let finger = new AbortController();

	const stop = () => {
		finger.abort();
		window.clearTimeout(press?.timer);
		const drag = press?.drag;
		press = null;
		drag?.cancel();
	};

	const onMove = (event: TouchEvent) => {
		const touch = event.touches[0];
		if (!(press && touch)) {
			return;
		}
		const at = { x: touch.clientX, y: touch.clientY };
		if (!staysPut(press, at)) {
			window.clearTimeout(press.timer);
		}
		if (press.area && !(press.held || press.axis)) {
			press.axis = axisOf(at.x - press.x, at.y - press.y);
			if (press.axis === "x") {
				window.clearTimeout(press.timer);
				press.from = at.x;
				press.drag = startDrag(press.area);
			}
		}
		if (press.drag) {
			press.trail.push({ t: event.timeStamp, x: at.x });
			press.drag.move(at.x - press.from);
		}
	};

	const onEnd = (event: TouchEvent) => {
		const done = press;
		press = null;
		window.clearTimeout(done?.timer);
		finger.abort();
		if (done?.held) {
			event.preventDefault();
		}
		done?.drag?.end(speedAt(done.trail, event.timeStamp));
	};

	const onStart = (event: TouchEvent) => {
		stop();
		const touch = event.touches[0];
		const { target } = event;
		if (
			!(phone.matches && touch && target instanceof Element) ||
			event.touches.length > 1
		) {
			return;
		}
		const now: Press = {
			area: swipeAreaAt(target, touch.clientX, touch.clientY),
			axis: null,
			drag: null,
			from: touch.clientX,
			held: false,
			timer: undefined,
			trail: [{ t: event.timeStamp, x: touch.clientX }],
			x: touch.clientX,
			y: touch.clientY,
		};
		press = now;
		// On what the finger touched: it gets the rest of the touch even when
		// the page takes it away in the meantime.
		finger = new AbortController();
		const { signal } = finger;
		const on = target as HTMLElement;
		on.addEventListener("touchmove", onMove, { passive: true, signal });
		on.addEventListener("touchend", onEnd, { passive: false, signal });
		on.addEventListener("touchcancel", stop, { passive: true, signal });
		const trigger = holdTriggerAt(target);
		if (trigger) {
			now.timer = window.setTimeout(() => {
				now.held = true;
				navigator.vibrate?.(10);
				trigger.click();
			}, HOLD_MS);
		}
	};

	// Android's own menu for a long press on a link comes after ours.
	const onContextMenu = (event: Event) => {
		if (press?.held) {
			event.preventDefault();
		}
	};

	const onClick = (event: MouseEvent) => {
		if (phone.matches) {
			onTabTap(event);
		}
	};

	document.addEventListener("touchstart", onStart, {
		capture: true,
		passive: true,
	});
	document.addEventListener("click", onClick, true);
	document.addEventListener("contextmenu", onContextMenu, true);
	return () => {
		stop();
		document.removeEventListener("touchstart", onStart, true);
		document.removeEventListener("click", onClick, true);
		document.removeEventListener("contextmenu", onContextMenu, true);
	};
}
