"use client";

import type { Table } from "@tanstack/react-table";
import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import { Button } from "@updatenight/ui/components/button";
import type { ComponentProps, ReactNode } from "react";

export interface AdminBulkAction {
	label: string;
	onClick: () => void;
	variant?: ComponentProps<typeof Button>["variant"];
}

/**
 * The bar above an admin grid: optional leading controls, the filter, sort and
 * view menus, then the actions for the selected rows (or `idle` when nothing
 * is selected).
 */
export function AdminGridToolbar<TData>({
	actions,
	busy,
	children,
	idle,
	selectedCount,
	table,
}: {
	actions: AdminBulkAction[];
	busy: boolean;
	children?: ReactNode;
	idle?: ReactNode;
	selectedCount: number;
	table: Table<TData>;
}) {
	const {
		grid: { DataGridFilterMenu, DataGridSortMenu, DataGridViewMenu },
	} = useAdminKit();
	return (
		<div className="flex flex-wrap items-center gap-2">
			{children}
			<DataGridFilterMenu table={table} />
			<DataGridSortMenu table={table} />
			<DataGridViewMenu table={table} />
			{selectedCount > 0 ? (
				<div className="ml-auto flex items-center gap-2" data-grid-action-bar>
					<span className="text-muted-foreground text-sm">
						{selectedCount} selected
					</span>
					{actions.map((action) => (
						<Button
							disabled={busy}
							key={action.label}
							onClick={action.onClick}
							size="sm"
							variant={action.variant}
						>
							{action.label}
						</Button>
					))}
				</div>
			) : (
				idle
			)}
		</div>
	);
}
