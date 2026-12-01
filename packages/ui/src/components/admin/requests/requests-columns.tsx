import type { ColumnDef } from "@tanstack/react-table";

export interface ToolRequestRow {
	_id: string;
	createdAt: string;
	note?: string;
	ogDescription?: string;
	ogImage?: string;
	ogTitle?: string;
	orgId?: string;
	publisherName?: string;
	status: string;
	url: string;
	userId?: string;
}

/** Columns of the tool requests grid, after the select column. */
export const TOOL_REQUEST_COLUMNS: ColumnDef<ToolRequestRow>[] = [
	{
		accessorKey: "status",
		header: "Status",
		size: 100,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "pending", label: "Pending" },
					{ value: "reviewed", label: "Reviewed" },
				],
			},
		},
	},
	{
		accessorKey: "publisherName",
		header: "Publisher",
		size: 140,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string | undefined) ?? "None"}
			</span>
		),
	},
	{
		accessorKey: "ogTitle",
		header: "Title",
		size: 220,
		cell: ({ getValue, row }) => (
			<span className="px-2 text-sm">
				{(getValue() as string | undefined) ?? row.original.url}
			</span>
		),
	},
	{
		accessorKey: "url",
		header: "URL",
		size: 260,
		meta: { cell: { variant: "url" } },
	},
	{
		accessorKey: "note",
		header: "Note",
		size: 200,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string | undefined) ?? "None"}
			</span>
		),
	},
	{
		accessorKey: "userId",
		header: "User",
		size: 110,
		cell: ({ getValue }) => {
			const userId = getValue() as string | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs tabular-nums">
					{userId ? userId.slice(-8) : "None"}
				</span>
			);
		},
	},
	{
		accessorKey: "createdAt",
		header: "Submitted",
		size: 130,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{new Date(getValue() as string).toLocaleString()}
			</span>
		),
	},
];
