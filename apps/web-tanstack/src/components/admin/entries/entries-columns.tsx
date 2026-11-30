import type { ColumnDef } from "@tanstack/react-table";
import { FlagIcon } from "lucide-react";
import { getDataGridSelectColumn } from "@updatenight/ui/components/data-grid/data-grid-select-column";
import { type EntryRow, formatEntryDate } from "./entries-shared";

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

export const ENTRY_COLUMNS: ColumnDef<EntryRow>[] = [
	getDataGridSelectColumn<EntryRow>(),
	{
		accessorKey: "name",
		header: "Name",
		size: 200,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "kind",
		header: "Kind",
		size: 90,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "tool", label: "Tool" },
					{ value: "skill", label: "Skill" },
					{ value: "mcp", label: "MCP" },
				],
			},
		},
	},
	{
		accessorKey: "status",
		header: "Status",
		size: 110,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "draft", label: "Draft" },
					{ value: "published", label: "Published" },
					{ value: "archived", label: "Archived" },
				],
			},
		},
	},
	{
		accessorKey: "pricing",
		header: "Pricing",
		size: 120,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "free", label: "Free" },
					{ value: "freemium", label: "Freemium" },
					{ value: "paid", label: "Paid" },
					{ value: "open-source", label: "Open-source" },
					{ value: "unknown", label: "Unknown" },
				],
			},
		},
	},
	{
		accessorKey: "featured",
		header: "Featured",
		size: 90,
		meta: { cell: { variant: "checkbox" } },
	},
	{
		accessorKey: "aiProcessed",
		header: "AI",
		size: 70,
		cell: ({ getValue }) => {
			const v = getValue() as boolean;
			return (
				<span className={`px-2 text-xs font-medium ${v ? "text-emerald-500" : "text-muted-foreground"}`}>
					{v ? "✓" : "–"}
				</span>
			);
		},
	},
	{
		accessorKey: "pendingRequests",
		header: "Requests",
		size: 90,
		cell: ({ getValue }) => {
			const count = getValue() as number;
			if (count === 0) return <span className="px-2 text-xs text-muted-foreground">–</span>;
			return (
				<span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-500">
					<FlagIcon className="size-3" />
					{count}
				</span>
			);
		},
	},
	{
		accessorKey: "tagline",
		header: "Tagline",
		size: 280,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "slug",
		header: "Slug",
		size: 160,
		cell: ({ getValue }) => (
			<span className="px-2 font-mono text-xs text-muted-foreground">{getValue() as string}</span>
		),
	},
	{
		accessorKey: "createdAt",
		header: "Created",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-xs text-muted-foreground">
				{formatEntryDate(getValue() as string)}
			</span>
		),
	},
];
