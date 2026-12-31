import type { ColumnDef, Table } from "@tanstack/react-table";
import type { ReactNode } from "react";

// The admin views draw their tables with the data grid of the app they run in.
// These types describe the part of the grid API the views use; each app hands
// its grid to AdminKitProvider (see components/admin/admin-kit.tsx).

export type AdminGridRowHeight = "short" | "medium" | "tall" | "extra-tall";

/** Options the admin views pass to the grid's useDataGrid. */
export interface AdminGridOptions<TData> {
	columns: ColumnDef<TData>[];
	data: TData[];
	enableSearch?: boolean;
	getRowId?: (row: TData) => string;
	onDataChange?: (data: TData[]) => void | Promise<void>;
	/** Asks first; false when cancelled, then the rows stay selected. */
	onRowsDelete?: (rows: TData[]) => Promise<boolean>;
	rowHeight?: AdminGridRowHeight;
}

/** What useDataGrid returns: the table, plus the props DataGrid spreads. */
export interface AdminGrid<TData> {
	table: Table<TData>;
}

export interface AdminDataGridProps<TData> extends AdminGrid<TData> {
	contextMenuExtraItems?: (rowIndex: number | null) => ReactNode;
	/** Grow to the height of the page instead of a fixed height. */
	fill?: boolean;
	/** The name of the table for screen readers, such as "News". */
	label?: string;
}

export interface AdminGridMenuProps<TData> {
	table: Table<TData>;
}

export interface AdminGridKit {
	DataGrid: <TData>(props: AdminDataGridProps<TData>) => ReactNode;
	DataGridFilterMenu: <TData>(props: AdminGridMenuProps<TData>) => ReactNode;
	DataGridSortMenu: <TData>(props: AdminGridMenuProps<TData>) => ReactNode;
	DataGridViewMenu: <TData>(props: AdminGridMenuProps<TData>) => ReactNode;
	getDataGridSelectColumn: <TData>() => ColumnDef<TData>;
	useDataGrid: <TData>(options: AdminGridOptions<TData>) => AdminGrid<TData>;
}
