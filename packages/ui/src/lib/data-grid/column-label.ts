import type { Column } from "@tanstack/react-table";

export function getDataGridColumnLabel<TData, TValue>(
	column: Column<TData, TValue>
): string {
	if (column.columnDef.meta?.label) {
		return column.columnDef.meta.label;
	}
	if (typeof column.columnDef.header === "string") {
		return column.columnDef.header;
	}
	return column.id;
}
