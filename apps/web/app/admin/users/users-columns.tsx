import type { ColumnDef } from "@tanstack/react-table";
import { getDataGridSelectColumn } from "@updatenight/ui/components/data-grid/data-grid-select-column";
import { CheckIcon } from "lucide-react";
import { getDiceBearUrl } from "@/src/lib/avatar";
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
				{/* biome-ignore lint/performance/noImgElement: admin page with dynamic external URLs */}
				<img
					alt={row.original.name || (getValue() as string)}
					className="h-5 w-5 shrink-0 rounded-full object-cover"
					height={20}
					src={
						row.original.image ??
						getDiceBearUrl(row.original.name || (getValue() as string))
					}
					width={20}
				/>
				<span className="truncate text-sm">{getValue() as string}</span>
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
		accessorKey: "username",
		header: "Username",
		size: 140,
		cell: ({ getValue }) => {
			const username = getValue() as string | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs">
					{username ? `@${username}` : "–"}
				</span>
			);
		},
	},
	{
		accessorKey: "emailVerified",
		header: "Verified",
		size: 85,
		cell: ({ getValue }) => {
			const verified = getValue() as boolean | undefined;
			return (
				<span
					className={`inline-flex px-2 text-xs ${verified ? "text-emerald-500" : "text-muted-foreground"}`}
				>
					{verified ? <CheckIcon className="size-3.5" /> : "–"}
				</span>
			);
		},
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
				<span
					className={`px-2 font-medium text-xs ${v ? "text-destructive" : "text-muted-foreground"}`}
				>
					{v ? "yes" : "no"}
				</span>
			);
		},
	},
	{
		accessorKey: "banReason",
		header: "Ban reason",
		size: 160,
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		accessorKey: "createdAt",
		header: "Joined",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{new Date(getValue() as string).toLocaleDateString()}
			</span>
		),
	},
];
