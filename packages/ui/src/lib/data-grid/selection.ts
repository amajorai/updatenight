import { getCellKey } from "@updatenight/ui/lib/data-grid/cell-key";
import type {
	CellPosition,
	CellRange,
	SelectionState,
} from "@updatenight/ui/lib/data-grid/types";

/**
 * The one range model of the grid. A selection is a rectangle between an
 * anchor (`start`, where the range began) and a moving `end`; the selected
 * cell keys are always derived from it here, never re-derived by callers.
 */

export function createEmptySelectionState(): SelectionState {
	return {
		selectedCells: new Set(),
		selectionRange: null,
		isSelecting: false,
	};
}

/** Every cell key in the rectangle between two cells, in column order. */
export function getRangeCellKeys(
	start: CellPosition,
	end: CellPosition,
	columnIds: string[]
): Set<string> {
	const startColIndex = columnIds.indexOf(start.columnId);
	const endColIndex = columnIds.indexOf(end.columnId);

	const minRow = Math.min(start.rowIndex, end.rowIndex);
	const maxRow = Math.max(start.rowIndex, end.rowIndex);
	const minCol = Math.min(startColIndex, endColIndex);
	const maxCol = Math.max(startColIndex, endColIndex);

	const selectedCells = new Set<string>();

	for (let rowIndex = minRow; rowIndex <= maxRow; rowIndex++) {
		for (let colIndex = minCol; colIndex <= maxCol; colIndex++) {
			const columnId = columnIds[colIndex];
			if (columnId) {
				selectedCells.add(getCellKey(rowIndex, columnId));
			}
		}
	}

	return selectedCells;
}

/** A selection state covering the rectangle between two cells. */
export function getRangeSelection(
	start: CellPosition,
	end: CellPosition,
	columnIds: string[],
	isSelecting = false
): SelectionState {
	return {
		selectedCells: getRangeCellKeys(start, end, columnIds),
		selectionRange: { start, end },
		isSelecting,
	};
}

/**
 * The anchor and moving end of the current range. Without a range both are
 * the focused cell, so extending from a single focused cell works the same.
 */
export function getRangeEnds(
	selectionRange: CellRange | null,
	focusedCell: CellPosition
): CellRange {
	return {
		start: selectionRange?.start || focusedCell,
		end: selectionRange?.end || focusedCell,
	};
}

/**
 * The cells an action (copy, cut, clear) works on: the selected cells, or
 * the focused cell when nothing is selected.
 */
export function getActiveCellKeys(
	selectionState: SelectionState,
	focusedCell: CellPosition | null
): string[] {
	if (selectionState.selectedCells.size > 0) {
		return Array.from(selectionState.selectedCells);
	}
	if (focusedCell) {
		return [getCellKey(focusedCell.rowIndex, focusedCell.columnId)];
	}
	return [];
}

/**
 * The selection a pointer press or a context menu starts with: a range
 * anchored on one cell, with that cell selected or (while a drag may still
 * grow it) nothing selected yet.
 */
export function getCellAnchorSelection(
	cell: CellPosition,
	{ isSelecting, selectCell }: { isSelecting: boolean; selectCell: boolean }
): SelectionState {
	return {
		selectedCells: selectCell
			? new Set([getCellKey(cell.rowIndex, cell.columnId)])
			: new Set(),
		selectionRange: { start: cell, end: cell },
		isSelecting,
	};
}

/** Adds or removes one cell (Ctrl or Cmd click); the result has no range. */
export function toggleCellSelection(
	selectedCells: Set<string>,
	cell: CellPosition
): SelectionState {
	const cellKey = getCellKey(cell.rowIndex, cell.columnId);
	const nextCells = new Set(selectedCells);
	if (nextCells.has(cellKey)) {
		nextCells.delete(cellKey);
	} else {
		nextCells.add(cellKey);
	}
	return { selectedCells: nextCells, selectionRange: null, isSelecting: false };
}

/** Every cell of the given rows (row selection mirrored as cell selection). */
export function getRowsSelection(
	rowIndices: number[],
	columnIds: string[]
): SelectionState {
	const selectedCells = new Set<string>();
	for (const rowIndex of rowIndices) {
		for (const columnId of columnIds) {
			selectedCells.add(getCellKey(rowIndex, columnId));
		}
	}
	return { selectedCells, selectionRange: null, isSelecting: false };
}
