export function getIsInPopover(element: unknown): boolean {
	if (!(element instanceof Element)) {
		return false;
	}

	return (
		element.closest("[data-grid-cell-editor]") !== null ||
		element.closest("[data-grid-popover]") !== null ||
		element.closest("[data-grid-action-bar]") !== null ||
		element.closest("[data-slot='dropdown-menu-content']") !== null ||
		element.closest("[data-slot='popover-content']") !== null
	);
}
