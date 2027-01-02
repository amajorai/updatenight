import { topModal } from "./place";
import { type Box, type Direction, startFrom, stepFrom } from "./steps";

/**
 * The lists of the page, as the keys see them. A row says that it is one with
 * `data-key-row`, and its like and save buttons say so with `data-key-action`.
 * The chosen row is the one with the focus: J puts the focus on the row's own
 * link, so Enter opens it, Ctrl+Enter opens it in a new tab and a screen
 * reader says what it is, all without code of ours.
 */
const ROW = "[data-key-row]";
/** The link that opens the row, where it is not the link of its heading. */
const OPENS = "[data-key-open]";
const HEADING_LINK = ":is(h1, h2, h3, h4) a[href]";

export type ItemAction = "like" | "save";

/** A row taller than this part of the window shows from its first line. */
const TALL = 0.6;

/** The link the keys last went to: from there the arrows move too. */
let reached: Element | null = null;

/** The entry or dialog on top, else the page. */
function scopeOf(): ParentNode {
	return topModal() ?? document;
}

/** On the screen or a scroll away from it, and not in a hidden slide. */
function isShown(element: HTMLElement): boolean {
	const { height, left, right, width } = element.getBoundingClientRect();
	return (
		width > 0 &&
		height > 0 &&
		right > 0 &&
		left < window.innerWidth &&
		!element.closest("[inert], [aria-hidden=true]")
	);
}

function linkOf(row: HTMLElement): HTMLElement | null {
	if (row.matches("a[href]")) {
		return row;
	}
	return (
		row.querySelector<HTMLElement>(OPENS) ??
		row.querySelector<HTMLElement>(HEADING_LINK)
	);
}

function rowsOf(): HTMLElement[] {
	return [...scopeOf().querySelectorAll<HTMLElement>(ROW)].filter(
		(row) => isShown(row) && linkOf(row) !== null
	);
}

/** The row with the focus, unless the reader scrolled away from it. */
function chosenRow(): HTMLElement | null {
	const row = document.activeElement?.closest<HTMLElement>(ROW);
	if (!(row && scopeOf().contains(row))) {
		return null;
	}
	const { bottom, top } = row.getBoundingClientRect();
	return bottom > 0 && top < window.innerHeight ? row : null;
}

/** Whether the page has a list to move in. */
export function hasRows(): boolean {
	return rowsOf().length > 0;
}

function choose(row: HTMLElement) {
	const link = linkOf(row);
	// `focusVisible` shows the ring also when the reader used the mouse before.
	link?.focus({ focusVisible: true, preventScroll: true } as FocusOptions);
	reached = link;
	const tall = row.offsetHeight > window.innerHeight * TALL;
	// The room for the bars at the top and the bottom is in shortcuts.css.
	row.scrollIntoView({
		behavior: "instant",
		block: tall ? "start" : "nearest",
	});
}

/** Chooses the next row that way. False when the key is not for the list. */
export function moveChoice(direction: Direction): boolean {
	const rows = rowsOf();
	const chosen = chosenRow();
	const at = chosen ? rows.indexOf(chosen) : -1;
	const arrow = direction !== "next" && direction !== "previous";
	// An arrow scrolls the page until the reader has chosen a row with J.
	if (arrow && (at < 0 || document.activeElement !== reached)) {
		return false;
	}
	const boxes: Box[] = rows.map((row) => row.getBoundingClientRect());
	const to =
		at < 0
			? startFrom(boxes, window.innerHeight, direction)
			: stepFrom(boxes, at, direction);
	const row = rows[to];
	if (row) {
		choose(row);
	}
	return Boolean(row) || !arrow;
}

/** The like or save buttons of a row, or those of the page's own item. */
function buttonsOf(
	action: ItemAction,
	within: ParentNode,
	row: HTMLElement | null
): HTMLElement[] {
	return [
		...within.querySelectorAll<HTMLElement>(`[data-key-action="${action}"]`),
	].filter((button) => button.closest(ROW) === row && isShown(button));
}

/** Whether the page has something to like or save. */
export function hasAction(action: ItemAction): boolean {
	return (
		buttonsOf(action, scopeOf(), null).length > 0 ||
		rowsOf().some((row) => buttonsOf(action, row, row).length > 0)
	);
}

/** Likes or saves the chosen row, else the item the page is about. */
export function actOnItem(action: ItemAction): boolean {
	const row = chosenRow();
	const [button] = buttonsOf(action, row ?? scopeOf(), row);
	button?.click();
	return button !== undefined;
}
