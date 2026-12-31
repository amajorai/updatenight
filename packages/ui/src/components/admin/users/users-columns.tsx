import type { ColumnDef } from "@tanstack/react-table";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { USER_ROLES, type UserRow } from "@updatenight/ui/lib/admin/users";
import { getDiceBearUrl } from "@updatenight/ui/lib/avatar";
import { CheckIcon } from "lucide-react";

/** Columns of the users grid, after the select column. */
export const USER_COLUMNS: ColumnDef<UserRow>[] = [
	{
		accessorKey: "email",
		header: "Email",
		size: 240,
		cell: ({ row, getValue }) => (
			<div className="flex items-center gap-2 px-2">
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
		// Only the role can be changed in the grid.
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-sm">
				{(getValue() as string) || "–"}
			</span>
		),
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
					className={`inline-flex px-2 text-xs ${verified ? "text-emerald-800 dark:text-emerald-400" : "text-muted-foreground"}`}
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
				options: USER_ROLES.map((role) => ({
					value: role,
					label: `${role.charAt(0).toUpperCase()}${role.slice(1)}`,
				})),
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
				<LocalTime format="date" value={getValue() as string} />
			</span>
		),
	},
];
