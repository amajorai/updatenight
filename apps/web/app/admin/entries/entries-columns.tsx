import type { ColumnDef } from "@tanstack/react-table";
import { getDataGridSelectColumn } from "@updatenight/ui/components/data-grid/data-grid-select-column";
import { CheckIcon, FlagIcon, Loader2Icon } from "lucide-react";
import type { EntryRow } from "./actions";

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
					{ value: "component-library", label: "Component library" },
					{ value: "component", label: "Component page" },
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
		header: () => "AI",
		size: 70,
		cell: ({ getValue }) => {
			const v = getValue() as boolean | "processing";
			if (v === "processing") {
				return (
					<Loader2Icon className="size-3 animate-spin text-muted-foreground" />
				);
			}
			return (
				<span
					className={`inline-flex font-medium text-xs ${v ? "text-emerald-500" : "text-muted-foreground"}`}
				>
					{v ? <CheckIcon className="size-3.5" /> : "–"}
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
			if (count === 0) {
				return <span className="px-2 text-muted-foreground text-xs">–</span>;
			}
			return (
				<span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-medium text-amber-500 text-xs">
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
			<span className="px-2 font-mono text-muted-foreground text-xs">
				{getValue() as string}
			</span>
		),
	},
	{
		accessorKey: "aiModel",
		header: "Model",
		size: 160,
		cell: ({ getValue }) => {
			const model = getValue() as string | null | undefined;
			return (
				<span className="px-2 font-mono text-muted-foreground text-xs">
					{model || "–"}
				</span>
			);
		},
	},
	{
		accessorKey: "aiProcessedAt",
		header: "Processed",
		size: 110,
		cell: ({ getValue }) => {
			const value = getValue() as string | null | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs">
					{value ? new Date(value).toLocaleDateString() : "–"}
				</span>
			);
		},
	},
	{
		id: "brand",
		header: "Brand",
		size: 150,
		accessorFn: (row) =>
			typeof row.brandId === "object" && row.brandId ? row.brandId.name : "",
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		id: "source",
		header: "Source",
		size: 100,
		accessorFn: (row) => row.source?.kind ?? "",
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		accessorKey: "viewCount",
		header: "Views",
		size: 80,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs tabular-nums">
				{(getValue() as number) ?? 0}
			</span>
		),
	},
	{
		id: "categories",
		header: "Categories",
		size: 200,
		accessorFn: (row) => row.categories?.join(", ") ?? "",
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		id: "tagCount",
		header: "Tags",
		size: 80,
		accessorFn: (row) => row.tags?.length ?? 0,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs tabular-nums">
				{(getValue() as number) || "–"}
			</span>
		),
	},
	{
		accessorKey: "publishedAt",
		header: "Published",
		size: 110,
		cell: ({ getValue }) => {
			const value = getValue() as string | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs">
					{value ? new Date(value).toLocaleDateString() : "–"}
				</span>
			);
		},
	},
	{
		accessorKey: "updatedAt",
		header: "Updated",
		size: 110,
		cell: ({ getValue }) => {
			const value = getValue() as string | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs">
					{value ? new Date(value).toLocaleDateString() : "–"}
				</span>
			);
		},
	},
	{
		accessorKey: "sponsored",
		header: "Sponsored",
		size: 90,
		cell: ({ getValue }) => {
			const value = getValue() as boolean | undefined;
			return (
				<span
					className={`inline-flex px-2 text-xs ${value ? "text-emerald-500" : "text-muted-foreground"}`}
				>
					{value ? <CheckIcon className="size-3.5" /> : "–"}
				</span>
			);
		},
	},
];
