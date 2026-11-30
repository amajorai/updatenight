"use client";

import type { Table } from "@tanstack/react-table";
import { Button } from "@updatenight/ui/components/button";
import { DataGridSortMenu } from "@updatenight/ui/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@updatenight/ui/components/data-grid/data-grid-view-menu";
import { DataGridFilterMenu } from "@updatenight/ui/components/data-grid/filter/data-grid-filter-menu";
import { Input } from "@updatenight/ui/components/input";
import { Search } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import type { UserRow } from "./users-types";

interface UsersToolbarProps {
	bulkBusy: boolean;
	data: UserRow[];
	handleBulkAction: (action: "delete" | "unban") => Promise<void>;
	loading: boolean;
	search: string;
	selectedIds: string[];
	setCommittedSearch: Dispatch<SetStateAction<string>>;
	setSearch: Dispatch<SetStateAction<string>>;
	table: Table<UserRow>;
}

// Search box, grid menus and the bulk action bar above the users grid
export function UsersToolbar({
	bulkBusy,
	data,
	handleBulkAction,
	loading,
	search,
	selectedIds,
	setCommittedSearch,
	setSearch,
	table,
}: UsersToolbarProps) {
	return (
		<div className="flex items-center gap-2">
			<div className="flex gap-2">
				<Input
					className="w-64"
					onChange={(e) => setSearch(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							setCommittedSearch(search);
						}
					}}
					placeholder="Search by email…"
					value={search}
				/>
				<Button
					aria-label="Search users"
					disabled={loading}
					onClick={() => setCommittedSearch(search)}
					size="sm"
					variant="outline"
				>
					<Search className="size-4" />
				</Button>
			</div>
			<DataGridFilterMenu table={table} />
			<DataGridSortMenu table={table} />
			<DataGridViewMenu table={table} />
			{selectedIds.length > 0 ? (
				<div className="ml-auto flex items-center gap-2" data-grid-action-bar>
					<span className="text-muted-foreground text-sm">
						{selectedIds.length} selected
					</span>
					<Button
						disabled={bulkBusy}
						onClick={() => handleBulkAction("unban")}
						size="sm"
						variant="outline"
					>
						Unban
					</Button>
					<Button
						disabled={bulkBusy}
						onClick={() => handleBulkAction("delete")}
						size="sm"
						variant="destructive"
					>
						Delete
					</Button>
				</div>
			) : (
				<span className="ml-auto text-muted-foreground text-sm">
					{data.length} users
				</span>
			)}
		</div>
	);
}
