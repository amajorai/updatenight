import {
	applyNavigationKey,
	clearSelectedCells,
	deleteSelectedRows,
	focusGridEdge,
	isGridEntryKey,
	isHeaderKey,
	isRowEdge,
} from "@updatenight/ui/hooks/data-grid/keyboard-actions";
import type { UseDataGridCellEventsResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-cell-events";
import type { UseDataGridCopyResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-copy";
import type { UseDataGridNavigationResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-navigation";
import type { UseDataGridPasteResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-paste";
import type { UseDataGridRowActionsResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-row-actions";
import type { UseDataGridSearchResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-search";
import type { UseDataGridSelectionResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-selection";
import type { UseDataGridStateResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-state";
import { SEARCH_SHORTCUT_KEY } from "@updatenight/ui/lib/data-grid/constants";
import {
	getColumnIds,
	getNavigableColumnIds,
} from "@updatenight/ui/lib/data-grid/navigation";
import type { NavigationDirection } from "@updatenight/ui/lib/data-grid/types";
import { useCallback } from "react";

interface UseDataGridKeyDownParams<TData> {
	blurCell: UseDataGridCellEventsResult<TData>["blurCell"];
	dir: UseDataGridStateResult<TData>["dir"];
	extendSelection: UseDataGridNavigationResult<TData>["extendSelection"];
	navigateCell: UseDataGridNavigationResult<TData>["navigateCell"];
	onCellsCopy: UseDataGridCopyResult<TData>["onCellsCopy"];
	onCellsCut: UseDataGridCopyResult<TData>["onCellsCut"];
	onCellsPaste: UseDataGridPasteResult<TData>["onCellsPaste"];
	onDataUpdate: UseDataGridSelectionResult<TData>["onDataUpdate"];
	onNavigateToNextMatch: UseDataGridSearchResult<TData>["onNavigateToNextMatch"];
	onNavigateToPrevMatch: UseDataGridSearchResult<TData>["onNavigateToPrevMatch"];
	onRowsDelete: UseDataGridNavigationResult<TData>["onRowsDelete"];
	onScrollToRow: UseDataGridRowActionsResult<TData>["onScrollToRow"];
	onSearchOpenChange: UseDataGridSearchResult<TData>["onSearchOpenChange"];
	onSelectionClear: UseDataGridSelectionResult<TData>["onSelectionClear"];
	propsRef: UseDataGridStateResult<TData>["propsRef"];
	selectAll: UseDataGridSelectionResult<TData>["selectAll"];
	store: UseDataGridStateResult<TData>["store"];
	tableRef: UseDataGridStateResult<TData>["tableRef"];
}

function useDataGridKeyDown<TData>({
	blurCell,
	dir,
	extendSelection,
	navigateCell,
	onCellsCopy,
	onCellsCut,
	onCellsPaste,
	onDataUpdate,
	onNavigateToNextMatch,
	onNavigateToPrevMatch,
	onRowsDelete,
	onScrollToRow,
	onSearchOpenChange,
	onSelectionClear,
	propsRef,
	selectAll,
	store,
	tableRef,
}: UseDataGridKeyDownParams<TData>) {
	const onDataGridKeyDown = useCallback(
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: keyboard event handler
		(event: KeyboardEvent) => {
			const currentState = store.getState();
			const { key, ctrlKey, metaKey, shiftKey, altKey } = event;
			const isCtrlPressed = ctrlKey || metaKey;

			if (
				propsRef.current.enableSearch &&
				isCtrlPressed &&
				!shiftKey &&
				key === SEARCH_SHORTCUT_KEY
			) {
				event.preventDefault();
				onSearchOpenChange(true);
				return;
			}

			if (
				propsRef.current.enableSearch &&
				currentState.searchOpen &&
				!currentState.editingCell
			) {
				if (key === "Enter") {
					event.preventDefault();
					if (shiftKey) {
						onNavigateToPrevMatch();
					} else {
						onNavigateToNextMatch();
					}
					return;
				}
				if (key === "Escape") {
					event.preventDefault();
					onSearchOpenChange(false);
					return;
				}
				return;
			}

			// Cell editing keyboard events (Enter, Tab, Escape) are handled by the cell variants
			// to ensure proper value commitment before navigation
			if (currentState.editingCell) {
				return;
			}

			if (
				isCtrlPressed &&
				(key === "Backspace" || key === "Delete") &&
				propsRef.current.onRowsDelete
			) {
				deleteSelectedRows<TData>({
					currentState,
					event,
					onRowsDelete,
					tableRef,
				});
				return;
			}

			if (!currentState.focusedCell) {
				if (isGridEntryKey(event) && propsRef.current.data.length > 0) {
					event.preventDefault();
					onScrollToRow({ rowIndex: 0 });
				}
				return;
			}

			if (isHeaderKey(event)) {
				return;
			}

			let direction: NavigationDirection | null = null;

			if (isCtrlPressed && !shiftKey && key === "a") {
				event.preventDefault();
				selectAll();
				return;
			}

			if (isCtrlPressed && !shiftKey && key === "c") {
				event.preventDefault();
				onCellsCopy();
				return;
			}

			if (
				isCtrlPressed &&
				!shiftKey &&
				key === "x" &&
				!propsRef.current.readOnly
			) {
				event.preventDefault();
				onCellsCut();
				return;
			}

			if (
				propsRef.current.enablePaste &&
				isCtrlPressed &&
				!shiftKey &&
				key === "v" &&
				!propsRef.current.readOnly
			) {
				event.preventDefault();
				onCellsPaste();
				return;
			}

			if (
				(key === "Delete" || key === "Backspace") &&
				!isCtrlPressed &&
				!propsRef.current.readOnly
			) {
				clearSelectedCells<TData>({
					currentState,
					event,
					onDataUpdate,
					onSelectionClear,
					store,
					tableRef,
				});
				return;
			}

			if (
				key === "Enter" &&
				shiftKey &&
				!propsRef.current.readOnly &&
				propsRef.current.onRowAdd
			) {
				event.preventDefault();
				const initialRowCount = propsRef.current.data.length;
				const currentColumnId = currentState.focusedCell.columnId;

				Promise.resolve(propsRef.current.onRowAdd())
					.then((result) => {
						if (result === null) {
							return;
						}

						onSelectionClear();

						const targetRowIndex = result.rowIndex ?? initialRowCount;
						const targetColumnId = result.columnId ?? currentColumnId;

						onScrollToRow({
							rowIndex: targetRowIndex,
							columnId: targetColumnId,
						});
					})
					.catch(() => {
						// Callback threw an error, don't proceed with scroll/focus
					});
				return;
			}

			switch (key) {
				case "ArrowUp":
					if (altKey && !isCtrlPressed && !shiftKey) {
						direction = "pageup";
					} else if (isCtrlPressed && shiftKey) {
						event.preventDefault();
						extendSelection("ctrl+up", "always");
						return;
					} else if (isCtrlPressed && !shiftKey) {
						direction = "ctrl+up";
					} else {
						direction = "up";
					}
					break;
				case "ArrowDown":
					if (altKey && !isCtrlPressed && !shiftKey) {
						direction = "pagedown";
					} else if (isCtrlPressed && shiftKey) {
						event.preventDefault();
						extendSelection("ctrl+down", "always");
						return;
					} else if (isCtrlPressed && !shiftKey) {
						direction = "ctrl+down";
					} else {
						direction = "down";
					}
					break;
				case "ArrowLeft":
					if (isCtrlPressed && shiftKey) {
						event.preventDefault();
						// The row edge on the left: the first column, the last in RTL
						extendSelection(dir === "rtl" ? "end" : "home", "always");
						return;
					}
					if (isCtrlPressed && !shiftKey) {
						direction = "home";
					} else {
						direction = "left";
					}
					break;
				case "ArrowRight":
					if (isCtrlPressed && shiftKey) {
						event.preventDefault();
						// The row edge on the right: the last column, the first in RTL
						extendSelection(dir === "rtl" ? "home" : "end", "always");
						return;
					}
					if (isCtrlPressed && !shiftKey) {
						direction = "end";
					} else {
						direction = "right";
					}
					break;
				case "Home":
					direction = isCtrlPressed ? "ctrl+home" : "home";
					break;
				case "End":
					direction = isCtrlPressed ? "ctrl+end" : "end";
					break;
				case "PageUp":
					direction = altKey ? "pageleft" : "pageup";
					break;
				case "PageDown":
					direction = altKey ? "pageright" : "pagedown";
					break;
				case "Escape":
					event.preventDefault();
					if (
						currentState.selectionState.selectedCells.size > 0 ||
						Object.keys(currentState.rowSelection).length > 0
					) {
						onSelectionClear();
					} else {
						blurCell();
					}
					return;
				case "Tab":
					// Forward is right, and left in RTL; Shift turns it around
					direction = shiftKey === (dir === "rtl") ? "right" : "left";
					if (
						isRowEdge({
							direction,
							from: currentState.focusedCell,
							isRtl: dir === "rtl",
							navigableColumnIds: getNavigableColumnIds(
								getColumnIds(propsRef.current.columns)
							),
						})
					) {
						blurCell();
						focusGridEdge(event);
						return;
					}
					break;
				default:
					break;
			}

			applyNavigationKey<TData>({
				currentState,
				direction,
				event,
				extendSelection,
				key,
				navigateCell,
				onSelectionClear,
				shiftKey,
			});
		},
		[
			dir,
			store,
			propsRef,
			blurCell,
			navigateCell,
			selectAll,
			onCellsCopy,
			onCellsCut,
			onCellsPaste,
			onDataUpdate,
			onSelectionClear,
			extendSelection,
			onSearchOpenChange,
			onNavigateToNextMatch,
			onNavigateToPrevMatch,
			onRowsDelete,
			onScrollToRow,
		]
	);

	return {
		onDataGridKeyDown,
	};
}

type UseDataGridKeyDownResult<TData> = ReturnType<
	typeof useDataGridKeyDown<TData>
>;

export { type UseDataGridKeyDownResult, useDataGridKeyDown };
