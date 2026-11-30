import type { ColumnDef } from "@tanstack/react-table";
import { getDataGridSelectColumn } from "@updatenight/ui/components/data-grid/data-grid-select-column";
import { getDiceBearUrl } from "@/lib/avatar";
import type { UserRow } from "./users-types";

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

export const USER_COLUMNS: ColumnDef<UserRow>[] = [
	getDataGridSelectColumn<UserRow>(),
	{
		accessorKey: "email",
		header: "Email",
		size: 240,
		cell: ({ row, getValue }) => (
			<div className="flex items-center gap-2 px-2">
				<img
					alt={row.original.name || (getValue() as string)}
					className="h-5 w-5 shrink-0 rounded-full object-cover"
					src={row.original.image ?? getDiceBearUrl(row.original.name || (getValue() as string))}
				/>
				<span className="text-sm truncate">{getValue() as string}</span>
			</div>
		),
	},
	{
		accessorKey: "name",
		header: "Name",
		size: 160,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "role",
		header: "Role",
		size: 110,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "user", label: "User" },
					{ value: "editor", label: "Editor" },
					{ value: "admin", label: "Admin" },
				],
			},
		},
	},
	{
		accessorKey: "banned",
		header: "Banned",
		size: 85,
		cell: ({ getValue }) => {
			const v = getValue() as boolean;
			return (
				<span className={`px-2 text-xs font-medium ${v ? "text-destructive" : "text-muted-foreground"}`}>
					{v ? "yes" : "no"}
				</span>
			);
		},
	},
	{
		accessorKey: "createdAt",
		header: "Joined",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-xs text-muted-foreground">
				{new Intl.DateTimeFormat("en-US", {
					dateStyle: "short",
					timeZone: "UTC",
				}).format(new Date(getValue() as string))}
			</span>
		),
	},
];
