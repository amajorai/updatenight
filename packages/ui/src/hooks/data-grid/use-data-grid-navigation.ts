import type { UseDataGridCopyResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-copy";
import type { UseDataGridSelectionResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-selection";
import type { UseDataGridStateResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-state";
import { getCellKey } from "@updatenight/ui/lib/data-grid/cell-key";
import { VIEWPORT_OFFSET } from "@updatenight/ui/lib/data-grid/constants";
import { getRowHeightValue } from "@updatenight/ui/lib/data-grid/layout";
import {
	DEFAULT_ROW_PAGE_SIZE,
	getNextCellPosition,
	getRowScrollAlign,
} from "@updatenight/ui/lib/data-grid/navigation";
import {
	getScrollDirection,
	scrollCellIntoView,
	scrollRowIntoView,
} from "@updatenight/ui/lib/data-grid/scroll";
import {
	createEmptySelectionState,
	getRangeEnds,
} from "@updatenight/ui/lib/data-grid/selection";
import type {
	CellPosition,
	NavigationDirection,
} from "@updatenight/ui/lib/data-grid/types";
// biome-ignore lint/performance/noNamespaceImport: used extensively throughout the file
import * as React from "react";

interface RevealCellParams {
	defer: boolean;
	direction: NavigationDirection;
	from: CellPosition;
	onRowsScrolled?: () => void;
	to: CellPosition;
}

interface UseDataGridNavigationParams<TData> {
	cellMapRef: UseDataGridStateResult<TData>["cellMapRef"];
	dataGridRef: UseDataGridStateResult<TData>["dataGridRef"];
	dir: UseDataGridStateResult<TData>["dir"];
	focusGuardRef: UseDataGridStateResult<TData>["focusGuardRef"];
	footerRef: UseDataGridStateResult<TData>["footerRef"];
	getRowCount: UseDataGridStateResult<TData>["getRowCount"];
	headerRef: UseDataGridStateResult<TData>["headerRef"];
	navigableColumnIds: UseDataGridStateResult<TData>["navigableColumnIds"];
	propsRef: UseDataGridStateResult<TData>["propsRef"];
	restoreFocus: UseDataGridCopyResult<TData>["restoreFocus"];
	rowHeight: UseDataGridStateResult<TData>["rowHeight"];
	rowMapRef: UseDataGridStateResult<TData>["rowMapRef"];
	rowVirtualizerRef: UseDataGridStateResult<TData>["rowVirtualizerRef"];
	selectRange: UseDataGridSelectionResult<TData>["selectRange"];
	store: UseDataGridStateResult<TData>["store"];
	tableRef: UseDataGridStateResult<TData>["tableRef"];
}

function useDataGridNavigation<TData>({
	cellMapRef,
	dataGridRef,
	dir,
	focusGuardRef,
	footerRef,
	getRowCount,
	headerRef,
	navigableColumnIds,
	propsRef,
	restoreFocus,
	rowHeight,
	rowMapRef,
	rowVirtualizerRef,
	selectRange,
	store,
	tableRef,
}: UseDataGridNavigationParams<TData>) {
	// Release focus guard after delay to allow async data re-renders to settle.
	// 300ms accounts for db sync and virtualized cell mounting.
	const releaseFocusGuard = React.useCallback((immediate = false) => {
		if (immediate) {
			focusGuardRef.current = false;
			return;
		}

		setTimeout(() => {
			focusGuardRef.current = false;
		}, 300);
	}, []);

	const focusCellWrapper = React.useCallback(
		(rowIndex: number, columnId: string) => {
			focusGuardRef.current = true;

			requestAnimationFrame(() => {
				// The focus left the grid in the meantime (a quick Tab): leave it there
				if (!store.getState().focusedCell) {
					releaseFocusGuard(true);
					return;
				}

				const cellKey = getCellKey(rowIndex, columnId);
				const cellWrapperElement = cellMapRef.current.get(cellKey);

				if (!cellWrapperElement) {
					const container = dataGridRef.current;
					if (container) {
						container.focus();
					}
					releaseFocusGuard();
					return;
				}

				cellWrapperElement.focus();
				releaseFocusGuard();
			});
		},
		[store, releaseFocusGuard]
	);

	const focusCell = React.useCallback(
		(rowIndex: number, columnId: string) => {
			store.batch(() => {
				store.setState("focusedCell", { rowIndex, columnId });
				store.setState("editingCell", null);
			});

			const currentState = store.getState();

			if (currentState.searchOpen) {
				return;
			}

			focusCellWrapper(rowIndex, columnId);
		},
		[store, focusCellWrapper]
	);

	const onRowsDelete = React.useCallback(
		async (rowIndices: number[]) => {
			if (!propsRef.current.onRowsDelete || rowIndices.length === 0) {
				return;
			}

			const currentTable = tableRef.current;
			const rows = currentTable?.getRowModel().rows;

			if (!rows || rows.length === 0) {
				return;
			}

			const currentState = store.getState();
			const currentFocusedColumn =
				currentState.focusedCell?.columnId ?? navigableColumnIds[0];

			const minDeletedRowIndex = Math.min(...rowIndices);

			const rowsToDelete: TData[] = [];
			for (const rowIndex of rowIndices) {
				const row = rows[rowIndex];
				if (row) {
					rowsToDelete.push(row.original);
				}
			}

			const deleted = await propsRef.current.onRowsDelete(
				rowsToDelete,
				rowIndices
			);

			if (deleted) {
				store.batch(() => {
					store.setState("selectionState", createEmptySelectionState());
					store.setState("rowSelection", {});
					store.setState("editingCell", null);
				});
			}

			requestAnimationFrame(() => {
				const newRowCount = getRowCount();

				if (newRowCount > 0 && currentFocusedColumn) {
					const targetRowIndex = Math.min(minDeletedRowIndex, newRowCount - 1);
					focusCell(targetRowIndex, currentFocusedColumn);
				}
			});
		},
		[propsRef, store, navigableColumnIds, focusCell, getRowCount]
	);

	const getNextPosition = React.useCallback(
		(from: CellPosition, direction: NavigationDirection) =>
			getNextCellPosition({
				direction,
				from,
				isRtl: dir === "rtl",
				navigableColumnIds,
				rowCount: getRowCount(),
				rowPageSize:
					rowVirtualizerRef.current?.getVirtualItems().length ||
					DEFAULT_ROW_PAGE_SIZE,
			}),
		[dir, navigableColumnIds, getRowCount]
	);

	/**
	 * Scrolls the grid so the cell moved to from `from` is in view. A row that
	 * is not rendered yet is scrolled to through the virtualizer first.
	 * `defer` runs the scrolls of rendered cells in the next frame (used when
	 * the focus moves with them); `onRowsScrolled` runs after a vertical scroll.
	 */
	const revealCell = React.useCallback(
		({ defer, direction, from, onRowsScrolled, to }: RevealCellParams) => {
			const container = dataGridRef.current;
			if (!container) {
				return;
			}

			const columnChanged = to.columnId !== from.columnId;
			const scrollColumn = () => {
				const targetCell = cellMapRef.current.get(
					getCellKey(to.rowIndex, to.columnId)
				);
				if (targetCell) {
					scrollCellIntoView({
						container,
						targetCell,
						tableRef,
						viewportOffset: VIEWPORT_OFFSET,
						direction: getScrollDirection(direction),
						isRtl: dir === "rtl",
					});
				}
			};

			const targetRow = rowMapRef.current.get(to.rowIndex);
			if (!targetRow) {
				const rowVirtualizer = rowVirtualizerRef.current;
				if (rowVirtualizer) {
					rowVirtualizer.scrollToIndex(to.rowIndex, {
						align: getRowScrollAlign(direction),
					});
					// Wait for the row to render before the horizontal scroll
					if (columnChanged) {
						requestAnimationFrame(scrollColumn);
					}
				} else {
					container.scrollTop = to.rowIndex * getRowHeightValue(rowHeight);
				}
				onRowsScrolled?.();
				return;
			}

			const schedule = (fn: () => void) => {
				if (defer) {
					requestAnimationFrame(fn);
				} else {
					fn();
				}
			};

			if (to.rowIndex !== from.rowIndex) {
				schedule(() => {
					const scrolled = scrollRowIntoView({
						align: getRowScrollAlign(direction),
						container,
						footer: footerRef.current,
						header: headerRef.current,
						row: targetRow,
						viewportOffset: VIEWPORT_OFFSET,
					});
					if (scrolled) {
						onRowsScrolled?.();
					}
				});
			}

			if (columnChanged) {
				schedule(scrollColumn);
			}
		},
		[dir, rowHeight]
	);

	const navigateCell = React.useCallback(
		(direction: NavigationDirection) => {
			const from = store.getState().focusedCell;
			if (!from) {
				return;
			}

			const to = getNextPosition(from, direction);
			if (to.rowIndex === from.rowIndex && to.columnId === from.columnId) {
				return;
			}

			focusCell(to.rowIndex, to.columnId);
			revealCell({ defer: true, direction, from, to });
		},
		[store, getNextPosition, focusCell, revealCell]
	);

	/**
	 * Moves the far end of the selected range (Shift and Ctrl+Shift with the
	 * arrow keys) while the focus stays on the anchor cell. A null direction
	 * keeps the end where it is. The grid takes the focus back after the rows
	 * scrolled, or always when `restoreFocusWhen` is "always".
	 */
	const extendSelection = React.useCallback(
		(
			direction: NavigationDirection | null,
			restoreFocusWhen: "always" | "after-row-scroll"
		) => {
			const { focusedCell, selectionState } = store.getState();
			if (!focusedCell) {
				return;
			}

			const { start, end } = getRangeEnds(
				selectionState.selectionRange,
				focusedCell
			);
			const to = direction ? getNextPosition(end, direction) : end;

			selectRange(start, to);

			const container = dataGridRef.current;
			if (direction) {
				revealCell({
					defer: false,
					direction,
					from: end,
					onRowsScrolled:
						restoreFocusWhen === "after-row-scroll"
							? () => restoreFocus(container)
							: undefined,
					to,
				});
			}
			if (restoreFocusWhen === "always") {
				restoreFocus(container);
			}
		},
		[store, getNextPosition, selectRange, revealCell, restoreFocus]
	);

	return {
		extendSelection,
		focusCell,
		focusCellWrapper,
		navigateCell,
		onRowsDelete,
		releaseFocusGuard,
	};
}

type UseDataGridNavigationResult<TData> = ReturnType<
	typeof useDataGridNavigation<TData>
>;

export { type UseDataGridNavigationResult, useDataGridNavigation };
