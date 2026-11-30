import type { Table } from "@tanstack/react-table";

/** The row a grid context menu was opened on, if any. */
export function rowAt<TData>(
	table: Table<TData>,
	rowIndex: number | null
): TData | undefined {
	if (rowIndex === null) {
		return;
	}
	return table.getRowModel().rows[rowIndex]?.original;
}

/** Ids (from the grid's getRowId) of the selected rows. */
export function selectedRowIds<TData>(table: Table<TData>): string[] {
	return table.getSelectedRowModel().rows.map((row) => row.id);
}
