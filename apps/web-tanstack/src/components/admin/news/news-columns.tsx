import type { ColumnDef } from "@tanstack/react-table";
import { getDataGridSelectColumn } from "@updatenight/ui/components/data-grid/data-grid-select-column";
import type { NewsRow } from "./news-shared";

// Columns
// ---------------------------------------------------------------------------

export const NEWS_COLUMNS: ColumnDef<NewsRow>[] = [
	getDataGridSelectColumn<NewsRow>(),
	{
		accessorKey: "title",
		header: "Title",
		size: 300,
		meta: { cell: { variant: "short-text" } },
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
				],
			},
		},
	},
	{
		accessorKey: "sourceName",
		header: "Source",
		size: 140,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "topics",
		header: "Topics",
		size: 200,
		cell: ({ getValue }) => {
			const topics = getValue() as string[];
			return (
				<span className="px-2 text-xs text-muted-foreground">
					{topics.join(", ")}
				</span>
			);
		},
	},
	{
		accessorKey: "postedAt",
		header: "Posted",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-xs text-muted-foreground">
				{new Date(getValue() as string).toLocaleDateString()}
			</span>
		),
	},
	{
		accessorKey: "sourceKind",
		header: "Kind",
		size: 90,
		cell: ({ getValue }) => (
			<span className="px-2 text-xs text-muted-foreground">{(getValue() as string) ?? "manual"}</span>
		),
	},
	{
		accessorKey: "aiProcessed",
		header: "AI",
		size: 80,
		cell: ({ getValue }) => {
			const processed = getValue() as boolean;
			return (
				<span className={`px-2 text-xs ${processed ? "text-green-500" : "text-muted-foreground"}`}>
					{processed ? "done" : "pending"}
				</span>
			);
		},
	},
];
