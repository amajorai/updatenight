import type { UseDataGridNavigationResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-navigation";
import type { UseDataGridSelectionResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-selection";
import type { UseDataGridStateResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-state";
import type { DataGridState } from "@updatenight/ui/hooks/data-grid/use-data-grid-store";
import { parseCellKey } from "@updatenight/ui/lib/data-grid/cell-key";
import {
	getClearedCellUpdates,
	getColumnById,
} from "@updatenight/ui/lib/data-grid/clipboard";
import {
	getNextCellPosition,
	RANGE_EXTEND_DIRECTIONS,
} from "@updatenight/ui/lib/data-grid/navigation";
import { getActiveCellKeys } from "@updatenight/ui/lib/data-grid/selection";
import type {
	CellPosition,
	NavigationDirection,
} from "@updatenight/ui/lib/data-grid/types";

interface DeleteSelectedRowsParams<TData> {
	currentState: DataGridState;
	event: KeyboardEvent;
	onRowsDelete: UseDataGridNavigationResult<TData>["onRowsDelete"];
	tableRef: UseDataGridStateResult<TData>["tableRef"];
}

function deleteSelectedRows<TData>({
	currentState,
	event,
	onRowsDelete,
	tableRef,
}: DeleteSelectedRowsParams<TData>) {
	const rowIndices = new Set<number>();

	const selectedRowIds = Object.keys(currentState.rowSelection);
	if (selectedRowIds.length > 0) {
		const currentTable = tableRef.current;
		const rows = currentTable?.getRowModel().rows ?? [];
		// The place in the list as it is sorted now; row.index is the unsorted one
		for (const [rowIndex, row] of rows.entries()) {
			if (currentState.rowSelection[row.id]) {
				rowIndices.add(rowIndex);
			}
		}
	} else if (currentState.selectionState.selectedCells.size > 0) {
		for (const cellKey of currentState.selectionState.selectedCells) {
			const { rowIndex } = parseCellKey(cellKey);
			rowIndices.add(rowIndex);
		}
	} else if (currentState.focusedCell) {
		rowIndices.add(currentState.focusedCell.rowIndex);
	}

	if (rowIndices.size > 0) {
		event.preventDefault();
		onRowsDelete(Array.from(rowIndices));
	}
}

interface ClearSelectedCellsParams<TData> {
	currentState: DataGridState;
	event: KeyboardEvent;
	onDataUpdate: UseDataGridSelectionResult<TData>["onDataUpdate"];
	onSelectionClear: UseDataGridSelectionResult<TData>["onSelectionClear"];
	store: UseDataGridStateResult<TData>["store"];
	tableRef: UseDataGridStateResult<TData>["tableRef"];
}

function clearSelectedCells<TData>({
	currentState,
	event,
	onDataUpdate,
	onSelectionClear,
	store,
	tableRef,
}: ClearSelectedCellsParams<TData>) {
	const cellsToClear = getActiveCellKeys(
		currentState.selectionState,
		currentState.focusedCell
	);

	if (cellsToClear.length > 0) {
		event.preventDefault();

		onDataUpdate(
			getClearedCellUpdates(cellsToClear, getColumnById(tableRef.current))
		);

		if (currentState.selectionState.selectedCells.size > 0) {
			onSelectionClear();
		}

		if (currentState.cutCells.size > 0) {
			store.setState("cutCells", new Set());
		}
	}
}

interface ApplyNavigationKeyParams<TData> {
	currentState: DataGridState;
	direction: NavigationDirection | null;
	event: KeyboardEvent;
	extendSelection: UseDataGridNavigationResult<TData>["extendSelection"];
	key: string;
	navigateCell: UseDataGridNavigationResult<TData>["navigateCell"];
	onSelectionClear: UseDataGridSelectionResult<TData>["onSelectionClear"];
	shiftKey: boolean;
}

/**
 * Shift with a key that moves one step or to the row edge grows the range;
 * Shift with any other movement key keeps the range end where it is. Without
 * Shift (and for Tab) the selection is dropped and the focus moves.
 */
function applyNavigationKey<TData>({
	currentState,
	direction,
	event,
	extendSelection,
	key,
	navigateCell,
	onSelectionClear,
	shiftKey,
}: ApplyNavigationKeyParams<TData>) {
	if (!direction) {
		return;
	}

	event.preventDefault();

	if (shiftKey && key !== "Tab" && currentState.focusedCell) {
		extendSelection(
			RANGE_EXTEND_DIRECTIONS.has(direction) ? direction : null,
			"after-row-scroll"
		);
		return;
	}

	if (currentState.selectionState.selectedCells.size > 0) {
		onSelectionClear();
	}
	navigateCell(direction);
}

const ENTRY_KEYS = new Set([
	"ArrowDown",
	"ArrowLeft",
	"ArrowRight",
	"ArrowUp",
	"End",
	"Home",
]);

/** A movement key on the grid itself, while no cell has the focus. */
function isGridEntryKey(event: KeyboardEvent): boolean {
	return event.target === event.currentTarget && ENTRY_KEYS.has(event.key);
}

/** Tab, and the keys of the resize handle, belong to the header they are in. */
function isHeaderKey(event: KeyboardEvent): boolean {
	const target = event.target instanceof Element ? event.target : null;
	return event.key === "Tab"
		? Boolean(target?.closest("[data-slot='grid-header']"))
		: Boolean(target?.closest("[role='separator']"));
}

/** Tab in this direction has no further cell in the row to go to. */
function isRowEdge({
	direction,
	from,
	isRtl,
	navigableColumnIds,
}: {
	direction: "left" | "right";
	from: CellPosition;
	isRtl: boolean;
	navigableColumnIds: string[];
}): boolean {
	const next = getNextCellPosition({
		direction,
		from,
		isRtl,
		navigableColumnIds,
		rowCount: from.rowIndex + 1,
	});
	return next.columnId === from.columnId;
}

/**
 * Puts the focus on the edge of the grid, so the browser's own Tab goes on to
 * what comes before or after it, and not to the checkbox of the next row.
 */
function focusGridEdge(event: KeyboardEvent) {
	const grid = event.currentTarget;
	if (grid instanceof HTMLElement) {
		const edge = event.shiftKey ? grid : grid.nextElementSibling;
		if (edge instanceof HTMLElement) {
			edge.focus({ preventScroll: true });
		}
	}
}

export {
	applyNavigationKey,
	clearSelectedCells,
	deleteSelectedRows,
	focusGridEdge,
	isGridEntryKey,
	isHeaderKey,
	isRowEdge,
};
