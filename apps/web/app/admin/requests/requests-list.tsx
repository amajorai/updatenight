"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { DropdownMenuItem } from "@updatenight/ui/components/dropdown-menu";
import { CheckIcon } from "lucide-react";
import { useCallback } from "react";
import { sileo } from "sileo";
import { DataGrid } from "@/src/components/data-grid/data-grid";
import { DataGridFilterMenu } from "@/src/components/data-grid/data-grid-filter-menu";
import { getDataGridSelectColumn } from "@/src/components/data-grid/data-grid-select-column";
import { DataGridSortMenu } from "@/src/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@/src/components/data-grid/data-grid-view-menu";
import { useDataGrid } from "@/src/hooks/use-data-grid";
import { markToolRequestReviewedAction } from "./actions";

export interface RequestRow {
	_id: string;
	createdAt: string;
	note?: string;
	ogDescription?: string;
	ogImage?: string;
	ogTitle?: string;
	status: string;
	url: string;
	userId?: string;
}

const REQUESTS_QUERY_KEY = ["admin", "requests"] as const;

const REQUESTS_COLUMNS: ColumnDef<RequestRow>[] = [
	getDataGridSelectColumn<RequestRow>(),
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
				{(getValue() as string | undefined) ?? "—"}
			</span>
		),
	},
	{
		accessorKey: "userId",
		header: "User",
		size: 110,
		cell: ({ getValue }) => {
			const v = getValue() as string | undefined;
			return (
				<span className="px-2 font-mono text-muted-foreground text-xs">
					{v ? v.slice(-8) : "—"}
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

export function RequestsList({ initialItems }: { initialItems: RequestRow[] }) {
	const queryClient = useQueryClient();

	const { data = [] } = useQuery({
		queryKey: REQUESTS_QUERY_KEY,
		initialData: initialItems,
		queryFn: async () => initialItems ?? [],
	});

	function patchCache(updater: (prev: RequestRow[]) => RequestRow[]) {
		queryClient.setQueryData<RequestRow[]>(REQUESTS_QUERY_KEY, (prev) =>
			updater(prev ?? [])
		);
	}

	const grid = useDataGrid<RequestRow>({
		data,
		columns: REQUESTS_COLUMNS,
		rowHeight: "short",
		enableSearch: true,
		getRowId: (row) => row._id,
	});

	async function handleMarkReviewed(id: string) {
		patchCache((prev) =>
			prev.map((r) => (r._id === id ? { ...r, status: "reviewed" } : r))
		);
		try {
			await markToolRequestReviewedAction(id);
			sileo.success({ title: "Marked reviewed" });
		} catch {
			patchCache((prev) =>
				prev.map((r) => (r._id === id ? { ...r, status: "pending" } : r))
			);
			sileo.error({ title: "Failed to update request." });
		}
	}

	const contextMenuExtraItems = useCallback(
		(rowIndex: number | null) => {
			if (rowIndex === null) {
				return null;
			}
			const row = grid.table.getRowModel().rows[rowIndex]?.original;
			if (!row) {
				return null;
			}
			return (
				<>
					{row.status === "pending" && (
						<DropdownMenuItem onSelect={() => handleMarkReviewed(row._id)}>
							<CheckIcon className="mr-2 size-3.5" />
							Mark reviewed
						</DropdownMenuItem>
					)}
					<DropdownMenuItem
						onSelect={() =>
							window.open(row.url, "_blank", "noopener,noreferrer")
						}
					>
						Open URL
					</DropdownMenuItem>
				</>
			);
		},
		// biome-ignore lint/correctness/useExhaustiveDependencies: handlers are stable refs
		[grid.table, handleMarkReviewed]
	);

	return (
		<div className="flex flex-col gap-4 p-4">
			<div className="flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Tool Requests</h1>
				<span className="text-foreground/40 text-sm">
					{data.filter((r) => r.status === "pending").length} pending ·{" "}
					{data.length} total
				</span>
			</div>
			<div className="flex items-center gap-2">
				<DataGridFilterMenu table={grid.table} />
				<DataGridSortMenu table={grid.table} />
				<DataGridViewMenu table={grid.table} />
			</div>
			<DataGrid
				{...grid}
				contextMenuExtraItems={contextMenuExtraItems}
				height={600}
			/>
		</div>
	);
}
