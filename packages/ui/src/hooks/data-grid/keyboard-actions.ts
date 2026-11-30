import type { UseDataGridNavigationResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-navigation";
import type { UseDataGridSelectionResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-selection";
import type { UseDataGridStateResult } from "@updatenight/ui/hooks/data-grid/use-data-grid-state";
import type { DataGridState } from "@updatenight/ui/hooks/data-grid/use-data-grid-store";
import { parseCellKey } from "@updatenight/ui/lib/data-grid/cell-key";
import { RANGE_EXTEND_DIRECTIONS } from "@updatenight/ui/lib/data-grid/navigation";
import { getActiveCellKeys } from "@updatenight/ui/lib/data-grid/selection";
import type { NavigationDirection } from "@updatenight/ui/lib/data-grid/types";
import { getEmptyCellValue } from "@updatenight/ui/lib/data-grid/values";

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
		for (const row of rows) {
			if (currentState.rowSelection[row.id]) {
				rowIndices.add(row.index);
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

		const updates: Array<{
			rowIndex: number;
			columnId: string;
			value: unknown;
		}> = [];

		const currentTable = tableRef.current;
		const tableColumns = currentTable?.getAllColumns() ?? [];
		const columnById = new Map(tableColumns.map((c) => [c.id, c]));

		for (const cellKey of cellsToClear) {
			const { rowIndex, columnId } = parseCellKey(cellKey);
			const column = columnById.get(columnId);
			const cellVariant = column?.columnDef?.meta?.cell?.variant;
			const emptyValue = getEmptyCellValue(cellVariant);
			updates.push({ rowIndex, columnId, value: emptyValue });
		}

		onDataUpdate(updates);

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

export { applyNavigationKey, clearSelectedCells, deleteSelectedRows };
