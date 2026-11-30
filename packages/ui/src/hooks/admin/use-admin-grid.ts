"use client";

import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import type {
	AdminGrid,
	AdminGridOptions,
} from "@updatenight/ui/lib/admin/admin-grid";
import { useMemo } from "react";

/**
 * The app's data grid for an admin table: a select column in front of
 * `columns`, short rows and search on unless the options say otherwise.
 * `columns` must keep its identity between renders.
 */
export function useAdminGrid<TData>({
	columns,
	...options
}: AdminGridOptions<TData>): AdminGrid<TData> {
	const { grid } = useAdminKit();
	const withSelect = useMemo(
		() => [grid.getDataGridSelectColumn<TData>(), ...columns],
		[grid, columns]
	);
	return grid.useDataGrid<TData>({
		enableSearch: true,
		rowHeight: "short",
		...options,
		columns: withSelect,
	});
}
