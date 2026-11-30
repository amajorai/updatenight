import type { Column, Table } from "@tanstack/react-table";
import {
	getCellKey,
	parseCellKey,
} from "@updatenight/ui/lib/data-grid/cell-key";
import {
	parsePastedValue,
	serializeCellValue,
} from "@updatenight/ui/lib/data-grid/clipboard-values";
import { NON_NAVIGABLE_COLUMN_IDS } from "@updatenight/ui/lib/data-grid/constants";
import type { CellUpdate } from "@updatenight/ui/lib/data-grid/types";
import { getEmptyCellValue } from "@updatenight/ui/lib/data-grid/values";

type ColumnById<TData> = Map<string, Column<TData, unknown>>;

/** "1 cell", "3 cells": the count in the copy, cut and paste messages. */
export function formatCellCount(count: number): string {
	return `${count} cell${count === 1 ? "" : "s"}`;
}

/** Every column of the table by id (an empty map before the table exists). */
export function getColumnById<TData>(
	table: Table<TData> | null | undefined
): ColumnById<TData> {
	return new Map(
		(table?.getAllColumns() ?? []).map((column) => [column.id, column])
	);
}

/** Updates that empty the given cells (Delete key, and the source cells of a cut). */
export function getClearedCellUpdates<TData>(
	cellKeys: Iterable<string>,
	columnById: ColumnById<TData>
): CellUpdate[] {
	const updates: CellUpdate[] = [];
	for (const cellKey of cellKeys) {
		const { rowIndex, columnId } = parseCellKey(cellKey);
		const variant = columnById.get(columnId)?.columnDef.meta?.cell?.variant;
		updates.push({ rowIndex, columnId, value: getEmptyCellValue(variant) });
	}
	return updates;
}

export interface CopiedCells {
	/** The copied cells, without the select and actions columns. */
	cellKeys: string[];
	/** One line per row, one tab separated field per column, in grid order. */
	tsv: string;
}

/** The selected cells as tab separated text for the clipboard. */
export function serializeCellsToTsv<TData>(
	table: Table<TData>,
	selectedCellKeys: string[]
): CopiedCells | null {
	const rows = table.getRowModel().rows;
	const cellKeys: string[] = [];
	const columnIds = new Set<string>();
	const rowIndices = new Set<number>();

	for (const cellKey of selectedCellKeys) {
		const { rowIndex, columnId } = parseCellKey(cellKey);
		if (!columnId || NON_NAVIGABLE_COLUMN_IDS.has(columnId)) {
			continue;
		}
		cellKeys.push(cellKey);
		columnIds.add(columnId);
		rowIndices.add(rowIndex);
	}
	if (cellKeys.length === 0) {
		return null;
	}

	const selectedKeys = new Set(cellKeys);
	const columns = table
		.getVisibleLeafColumns()
		.filter((column) => columnIds.has(column.id));
	const sortedRowIndices = Array.from(rowIndices).sort((a, b) => a - b);

	const tsv = sortedRowIndices
		.map((rowIndex) => {
			const cellsById = new Map(
				(rows[rowIndex]?.getVisibleCells() ?? []).map((cell) => [
					cell.column.id,
					cell,
				])
			);
			return columns
				.map((column) => {
					const cell = cellsById.get(column.id);
					if (!(cell && selectedKeys.has(getCellKey(rowIndex, column.id)))) {
						return "";
					}
					return serializeCellValue(
						cell.getValue(),
						column.columnDef.meta?.cell?.variant
					);
				})
				.join("\t");
		})
		.join("\n");

	return { cellKeys, tsv };
}

export interface PasteTarget<TData> {
	columnById: ColumnById<TData>;
	navigableColumnIds: string[];
	/** Rows the table has now; pasted rows past the end are dropped. */
	rowCount: number;
	startColIndex: number;
	startRowIndex: number;
}

export interface PasteResult {
	/** The bottom right cell the paste reached (skipped cells included). */
	endColIndex: number;
	endRowIndex: number;
	skipped: number;
	updates: CellUpdate[];
}

/** The cell updates for pasted rows of fields, from the start cell rightwards and down. */
export function getPasteUpdates<TData>(
	pastedRows: string[][],
	{
		columnById,
		navigableColumnIds,
		rowCount,
		startColIndex,
		startRowIndex,
	}: PasteTarget<TData>
): PasteResult {
	const result: PasteResult = {
		endColIndex: startColIndex,
		endRowIndex: startRowIndex,
		skipped: 0,
		updates: [],
	};

	for (const [rowOffset, pastedRow] of pastedRows.entries()) {
		const rowIndex = startRowIndex + rowOffset;
		if (rowIndex >= rowCount) {
			break;
		}

		for (const [colOffset, text] of pastedRow.entries()) {
			const colIndex = startColIndex + colOffset;
			const columnId = navigableColumnIds[colIndex];
			if (!columnId) {
				break;
			}

			const cellOpts = columnById.get(columnId)?.columnDef.meta?.cell;
			const pasted = parsePastedValue(text, cellOpts);
			if (pasted.skip) {
				result.skipped++;
			} else {
				result.updates.push({ rowIndex, columnId, value: pasted.value });
			}
			result.endRowIndex = Math.max(result.endRowIndex, rowIndex);
			result.endColIndex = Math.max(result.endColIndex, colIndex);
		}
	}

	return result;
}
