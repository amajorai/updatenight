/**
 * Who moves when a finger goes down on the phone drawer: the drawer, or the
 * content inside it. Base UI lets the content scroll whenever it can, so this
 * runs just before it and takes the scrolling away where the drawer comes
 * first (see components/phone-drawer.tsx).
 */

/** Base UI leaves a touch inside an element with this alone. */
const IGNORE = "data-base-ui-swipe-ignore";

/** The drawer can always be held here, also over scrolled content. */
const HOLDS = "[data-slot=dialog-header], [data-slot=drawer-handle]";

/** Fields where typing opens the on-screen keyboard. */
const KEYBOARD_TYPES = new Set([
	"date",
	"datetime-local",
	"email",
	"month",
	"number",
	"password",
	"search",
	"tel",
	"text",
	"time",
	"url",
	"week",
]);

/**
 * What a touch does to the drawer's content:
 * - `scroll`: it scrolls, and the drawer stays where it is;
 * - `drawer`: the drawer moves, and nothing inside it scrolls;
 * - `either`: content at its top scrolls up, and hands a pull down to the
 *   drawer, as Base UI does on its own.
 */
export function touchMoves({
	full,
	onHeader,
	scrolled,
}: {
	/** The drawer is at its full height. */
	full: boolean;
	/** The finger is on the handle or the header. */
	onHeader: boolean;
	/** The content under the finger is not at its top. */
	scrolled: boolean;
}): "drawer" | "either" | "scroll" {
	if (onHeader) {
		return "drawer";
	}
	if (scrolled) {
		return "scroll";
	}
	return full ? "either" : "drawer";
}

/** The boxes between a touch and the card that scroll up and down. */
function scrollersAt(target: Element, card: Element): HTMLElement[] {
	const found: HTMLElement[] = [];
	let node: Element | null = target;
	while (node && card.contains(node)) {
		if (
			node instanceof HTMLElement &&
			node.scrollHeight > node.clientHeight &&
			["auto", "scroll"].includes(getComputedStyle(node).overflowY)
		) {
			found.push(node);
		}
		node = node.parentElement;
	}
	return found;
}

/**
 * Settles who moves for the touch that starts now. Returns what puts the
 * content back once the finger is gone.
 */
export function startDrawerTouch(
	target: EventTarget,
	card: HTMLElement,
	full: boolean
): () => void {
	const element = target instanceof Element ? target : null;
	if (!element) {
		return () => undefined;
	}
	const scrollers = scrollersAt(element, card);
	const moves = touchMoves({
		full,
		onHeader: element.closest(HOLDS) !== null,
		scrolled: scrollers.some((box) => box.scrollTop > 0),
	});
	if (moves === "either") {
		return () => undefined;
	}
	if (moves === "scroll") {
		card.setAttribute(IGNORE, "");
		return () => card.removeAttribute(IGNORE);
	}
	const before = scrollers.map((box) => box.style.overflowY);
	for (const box of scrollers) {
		box.style.overflowY = "hidden";
	}
	return () => {
		for (const [index, box] of scrollers.entries()) {
			box.style.overflowY = before[index] ?? "";
		}
	};
}

/** Whether typing goes into this element, so a phone shows its keyboard. */
export function takesTyping(target: EventTarget | null): boolean {
	if (target instanceof HTMLInputElement) {
		return (
			KEYBOARD_TYPES.has(target.type) && !(target.readOnly || target.disabled)
		);
	}
	if (target instanceof HTMLTextAreaElement) {
		return !(target.readOnly || target.disabled);
	}
	return target instanceof HTMLElement && target.isContentEditable;
}
