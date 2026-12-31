export function getIsInPopover(element: unknown): boolean {
	if (!(element instanceof Element)) {
		return false;
	}

	return (
		element.closest("[data-grid-cell-editor]") !== null ||
		element.closest("[data-grid-popover]") !== null ||
		element.closest("[data-grid-action-bar]") !== null ||
		element.closest("[data-slot='dropdown-menu-content']") !== null ||
		element.closest("[data-slot='popover-content']") !== null ||
		// A dialog keeps the focus and the selected rows it asks about.
		element.closest("[data-slot='alert-dialog-content']") !== null ||
		element.closest("[data-slot='dialog-content']") !== null ||
		// On phones the grid's menus and popovers open as the bottom drawer.
		element.closest("[data-slot='drawer-content']") !== null
	);
}

/** A key that types a character (no Ctrl or Cmd chord). */
export function isPrintableKey(event: {
	ctrlKey: boolean;
	key: string;
	metaKey: boolean;
}): boolean {
	return event.key.length === 1 && !event.ctrlKey && !event.metaKey;
}

/** Moves the text caret to the end of an editable element. */
export function placeCaretAtEnd(element: HTMLElement): void {
	const range = document.createRange();
	const selection = window.getSelection();
	range.selectNodeContents(element);
	range.collapse(false);
	selection?.removeAllRanges();
	selection?.addRange(range);
}

/** True when a drag event left the element's box (not just moved onto a child). */
export function isPointerOutside(event: {
	clientX: number;
	clientY: number;
	currentTarget: Element;
}): boolean {
	const rect = event.currentTarget.getBoundingClientRect();
	return (
		event.clientX <= rect.left ||
		event.clientX >= rect.right ||
		event.clientY <= rect.top ||
		event.clientY >= rect.bottom
	);
}
