/** The parts of an element that say whether keys are typed into it. */
export interface KeyTarget {
	isContentEditable?: boolean;
	tagName?: string;
}

const FIELDS = new Set(["INPUT", "SELECT", "TEXTAREA"]);

/** A key is typed into a field, not taken as a shortcut, inside one. */
export function isTypingTarget(target: KeyTarget | null): boolean {
	if (!target) {
		return false;
	}
	return (
		target.isContentEditable === true ||
		FIELDS.has((target.tagName ?? "").toUpperCase())
	);
}

/**
 * What a key press lands on.
 *
 *   page     the page itself, with nothing over it
 *   sheet    an entry that is open over its list; its like and save work
 *   covered  a dialog, a menu or a popover, which has keys of its own
 */
export interface Place {
	layer: "covered" | "page" | "sheet";
	typing: boolean;
}

/** An entry open over a list (intercepted-modal.tsx). */
const SHEET = "[data-key-sheet]";

/** What lies over the whole page, so that the keys of the page stop. */
const MODAL = [
	SHEET,
	'[aria-modal="true"]',
	'[role="alertdialog"]',
	'[data-slot="dialog-content"]',
	'[data-slot="drawer-content"]',
	'[data-slot="sheet-content"]',
].join();

/** What takes the keys only while the focus is in it. */
const POPUP =
	'[role="dialog"], [role="listbox"], [role="menu"], [data-slot="popover-content"]';

/** The window over the page, if there is one: the last one opened. */
export function topModal(): HTMLElement | null {
	const open = [...document.querySelectorAll<HTMLElement>(MODAL)].filter(
		(one) =>
			one.getClientRects().length > 0 && !one.closest("[data-closed], [inert]")
	);
	return open.at(-1) ?? null;
}

/** The layer on top, whatever has the focus. */
export function topLayer(): Place["layer"] {
	const modal = topModal();
	if (!modal) {
		return "page";
	}
	return modal.matches(SHEET) ? "sheet" : "covered";
}

/** Where a key press lands. */
export function lookAt(event: Event): Place {
	if (typeof document === "undefined") {
		return { layer: "page", typing: false };
	}
	const target = event.target instanceof HTMLElement ? event.target : null;
	const popup = target?.closest(POPUP);
	return {
		layer: popup && !popup.matches(SHEET) ? "covered" : topLayer(),
		typing: isTypingTarget(target),
	};
}
