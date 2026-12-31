"use client";

import type { Table } from "@tanstack/react-table";
import {
	type AdminBulkAction,
	AdminGridToolbar,
} from "@updatenight/ui/components/admin/admin-grid-toolbar";
import { AdminSearch } from "@updatenight/ui/components/admin/admin-search";
import { type UserRow, usersShown } from "@updatenight/ui/lib/admin/users";

/**
 * The bar above the users grid: a search on name and email that asks the
 * server when Enter or the search button is pressed, the grid menus, and the
 * bulk actions (or the user count when nothing is selected).
 */
export function UsersToolbar({
	actions,
	busy,
	loading,
	onSearch,
	selectedCount,
	table,
	total,
}: {
	actions: AdminBulkAction[];
	busy: boolean;
	loading: boolean;
	onSearch: (search: string) => void;
	selectedCount: number;
	table: Table<UserRow>;
	total: number;
}) {
	return (
		<AdminGridToolbar
			actions={actions}
			busy={busy}
			idle={
				<span className="pl-2 text-muted-foreground text-sm tabular-nums">
					{usersShown(total)}
				</span>
			}
			selectedCount={selectedCount}
			table={table}
		>
			<AdminSearch
				label="Search users"
				loading={loading}
				onSearch={onSearch}
				placeholder="Search by name or email…"
			/>
		</AdminGridToolbar>
	);
}
