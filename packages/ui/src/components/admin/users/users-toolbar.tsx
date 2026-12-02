"use client";

import type { Table } from "@tanstack/react-table";
import {
	type AdminBulkAction,
	AdminGridToolbar,
} from "@updatenight/ui/components/admin/admin-grid-toolbar";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import type { UserRow } from "@updatenight/ui/lib/admin/users";
import { Search } from "lucide-react";
import { useState } from "react";

/**
 * The bar above the users grid: an email search that asks the server when
 * Enter or the search button is pressed, the grid menus, and the bulk actions
 * (or the user count when nothing is selected).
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
	const [search, setSearch] = useState("");
	return (
		<AdminGridToolbar
			actions={actions}
			busy={busy}
			idle={
				<span className="pl-2 text-muted-foreground text-sm tabular-nums">
					{total} users
				</span>
			}
			selectedCount={selectedCount}
			table={table}
		>
			<div className="flex w-full gap-2 sm:w-auto">
				<Input
					className="w-full sm:w-64"
					onChange={(e) => setSearch(e.target.value)}
					onKeyDown={(e) => {
						if (
							e.key === "Enter" &&
							!(e.nativeEvent.isComposing || e.keyCode === 229)
						) {
							onSearch(search);
						}
					}}
					placeholder="Search by email…"
					value={search}
				/>
				<Button
					aria-label="Search users"
					disabled={loading}
					onClick={() => onSearch(search)}
					size="sm"
					variant="secondary"
				>
					<Search className="size-4" />
				</Button>
			</div>
		</AdminGridToolbar>
	);
}
