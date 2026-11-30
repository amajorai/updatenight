"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@updatenight/ui/components/button";
import { DataGrid } from "@updatenight/ui/components/data-grid/data-grid";
import { getDataGridSelectColumn } from "@updatenight/ui/components/data-grid/data-grid-select-column";
import { DataGridSortMenu } from "@updatenight/ui/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@updatenight/ui/components/data-grid/data-grid-view-menu";
import { DataGridFilterMenu } from "@updatenight/ui/components/data-grid/filter/data-grid-filter-menu";
import { DropdownMenuItem } from "@updatenight/ui/components/dropdown-menu";
import { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import { CheckIcon } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/src/components/confirm-dialog";
import { PageHeader } from "@/src/components/page-header";
import {
	bulkDeleteRequestsAction,
	bulkMarkReviewedAction,
	markToolRequestReviewedAction,
} from "./actions";

export interface RequestRow {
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
		accessorKey: "publisherName",
		header: "Publisher",
		size: 140,
		cell: ({ getValue }) => {
			const v = getValue() as string | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs">
					{v ?? "None"}
				</span>
			);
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
				{(getValue() as string | undefined) ?? "None"}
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
					{v ? v.slice(-8) : "None"}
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
	const { confirm, dialog: confirmDialog } = useConfirm();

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

	function invalidate() {
		queryClient.invalidateQueries({ queryKey: REQUESTS_QUERY_KEY });
	}

	const [bulkBusy, setBulkBusy] = useState(false);

	const grid = useDataGrid<RequestRow>({
		data,
		columns: REQUESTS_COLUMNS,
		rowHeight: "short",
		enableSearch: true,
		getRowId: (row) => row._id,
	});

	const selectedRows = grid.table.getSelectedRowModel().rows;
	const selectedIds = selectedRows.map((r) => r.original._id);

	async function doBulkMarkReviewed(ids: string[]) {
		patchCache((prev) =>
			prev.map((r) => (ids.includes(r._id) ? { ...r, status: "reviewed" } : r))
		);
		const result = await bulkMarkReviewedAction(ids);
		if (!result.ok) {
			invalidate();
			toast.error(result.error ?? "Failed");
			return;
		}
		toast.success(`Marked ${ids.length} reviewed`);
	}

	async function doBulkDelete(ids: string[]) {
		patchCache((prev) => prev.filter((r) => !ids.includes(r._id)));
		const result = await bulkDeleteRequestsAction(ids);
		if (!result.ok) {
			invalidate();
			toast.error(result.error ?? "Delete failed");
			return;
		}
		toast.success(
			`Deleted ${ids.length} request${ids.length === 1 ? "" : "s"}`
		);
	}

	async function handleBulkAction(action: "mark-reviewed" | "delete") {
		if (!selectedIds.length) {
			return;
		}
		if (
			action === "delete" &&
			!(await confirm({
				title: `Delete ${selectedIds.length} tool request${selectedIds.length === 1 ? "" : "s"}?`,
				description:
					"The selected tool requests are deleted permanently. This cannot be undone.",
				actionLabel: "Delete",
				destructive: true,
			}))
		) {
			return;
		}
		setBulkBusy(true);
		try {
			if (action === "mark-reviewed") {
				await doBulkMarkReviewed(selectedIds);
			} else {
				await doBulkDelete(selectedIds);
			}
			grid.table.resetRowSelection();
		} catch (err) {
			invalidate();
			toast.error(
				err instanceof Error ? err.message : "An unexpected error occurred"
			);
		} finally {
			setBulkBusy(false);
		}
	}

	async function handleMarkReviewed(id: string) {
		patchCache((prev) =>
			prev.map((r) => (r._id === id ? { ...r, status: "reviewed" } : r))
		);
		try {
			await markToolRequestReviewedAction(id);
			toast.success("Marked reviewed");
		} catch {
			patchCache((prev) =>
				prev.map((r) => (r._id === id ? { ...r, status: "pending" } : r))
			);
			toast.error("Failed to update request.");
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
						<DropdownMenuItem onClick={() => handleMarkReviewed(row._id)}>
							<CheckIcon className="mr-2 size-3.5" />
							Mark reviewed
						</DropdownMenuItem>
					)}
					<DropdownMenuItem
						onClick={() =>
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
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
			{confirmDialog}
			<div className="flex items-center justify-between">
				<PageHeader title="Tool requests" />
				<span className="text-foreground/40 text-sm">
					{data.filter((r) => r.status === "pending").length} pending ·{" "}
					{data.length} total
				</span>
			</div>
			<div className="flex items-center gap-2">
				<DataGridFilterMenu table={grid.table} />
				<DataGridSortMenu table={grid.table} />
				<DataGridViewMenu table={grid.table} />
				{selectedIds.length > 0 && (
					<div className="ml-auto flex items-center gap-2" data-grid-action-bar>
						<span className="text-muted-foreground text-sm">
							{selectedIds.length} selected
						</span>
						<Button
							disabled={bulkBusy}
							onClick={() => handleBulkAction("mark-reviewed")}
							size="sm"
							variant="outline"
						>
							Mark Reviewed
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
				)}
			</div>
			<DataGrid {...grid} contextMenuExtraItems={contextMenuExtraItems} fill />
		</div>
	);
}
