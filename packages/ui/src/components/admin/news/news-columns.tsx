import type { ColumnDef } from "@tanstack/react-table";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import type { NewsRow } from "@updatenight/ui/lib/admin/news";
import { Loader2Icon } from "lucide-react";

/** Columns of the news grid, after the select column. */
export const NEWS_COLUMNS: ColumnDef<NewsRow>[] = [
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
					{ value: "draft", label: "Draft", state: "waiting" },
					{ value: "published", label: "Published", state: "good" },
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
				<span className="px-2 text-muted-foreground text-xs">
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
			<span className="px-2 text-muted-foreground text-xs">
				<LocalTime format="date" plainDays value={getValue() as string} />
			</span>
		),
	},
	{
		accessorKey: "sourceKind",
		header: "Kind",
		size: 90,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string) ?? "manual"}
			</span>
		),
	},
	{
		accessorKey: "aiProcessed",
		header: () => "AI",
		size: 80,
		cell: ({ getValue }) => {
			const v = getValue() as boolean | "processing";
			if (v === "processing") {
				return (
					<Loader2Icon className="size-3 animate-spin text-muted-foreground" />
				);
			}
			return (
				<span
					className={`text-xs ${v ? "text-green-500" : "text-muted-foreground"}`}
				>
					{v ? "done" : "pending"}
				</span>
			);
		},
	},
	{
		accessorKey: "sentiment",
		header: "Sentiment",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		accessorKey: "category",
		header: "Category",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		accessorKey: "aiModel",
		header: "Model",
		size: 160,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs tabular-nums">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		accessorKey: "aiProcessedAt",
		header: "Processed",
		size: 110,
		cell: ({ getValue }) => {
			const value = getValue() as string | null | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs">
					<LocalTime fallback="–" format="date" value={value} />
				</span>
			);
		},
	},
];
