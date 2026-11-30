"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { DataGrid } from "@updatenight/ui/components/data-grid/data-grid";
import { getDataGridSelectColumn } from "@updatenight/ui/components/data-grid/data-grid-select-column";
import { DataGridSortMenu } from "@updatenight/ui/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@updatenight/ui/components/data-grid/data-grid-view-menu";
import { DataGridFilterMenu } from "@updatenight/ui/components/data-grid/filter/data-grid-filter-menu";
import { DropdownMenuItem } from "@updatenight/ui/components/dropdown-menu";
import { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/src/components/page-header";
import {
	bulkApproveSponsorshipsAction,
	bulkCancelSponsorshipsAction,
	fetchAdminSponsorshipsAction,
} from "./actions";

export interface SponsorshipRow {
	_id: string;
	companyName?: string;
	endsAt?: string;
	polarOrderId?: string;
	polarSubscriptionId?: string;
	slot: string;
	startsAt?: string;
	status: string;
	websiteUrl?: string;
}

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

const SPONSORSHIP_COLUMNS: ColumnDef<SponsorshipRow>[] = [
	getDataGridSelectColumn<SponsorshipRow>(),
	{
		accessorKey: "slot",
		header: "Slot",
		size: 110,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "starter", label: "Starter" },
					{ value: "newsletter", label: "Newsletter" },
					{ value: "platinum", label: "Platinum" },
					{ value: "spotlight", label: "Spotlight" },
				],
			},
		},
	},
	{
		accessorKey: "status",
		header: "Status",
		size: 100,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "active", label: "Active" },
					{ value: "pending", label: "Pending" },
					{ value: "canceled", label: "Canceled" },
					{ value: "expired", label: "Expired" },
				],
			},
		},
	},
	{
		accessorKey: "companyName",
		header: "Company",
		size: 160,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "websiteUrl",
		header: "Website",
		size: 200,
		meta: { cell: { variant: "url" } },
	},
	{
		accessorKey: "startsAt",
		header: "Starts",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{getValue()
					? new Date(getValue() as string).toLocaleDateString()
					: "None"}
			</span>
		),
	},
	{
		accessorKey: "endsAt",
		header: "Ends",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{getValue()
					? new Date(getValue() as string).toLocaleDateString()
					: "None"}
			</span>
		),
	},
	{
		accessorKey: "polarSubscriptionId",
		header: "Subscription ID",
		size: 160,
		cell: ({ getValue, row }) => {
			const v = (getValue() as string | undefined) ?? row.original.polarOrderId;
			return (
				<span className="px-2 font-mono text-muted-foreground text-xs">
					{v ? `${v.slice(0, 14)}…` : "None"}
				</span>
			);
		},
	},
];

// ---------------------------------------------------------------------------
// Main client component
// ---------------------------------------------------------------------------

interface SponsorshipsClientProps {
	items: SponsorshipRow[];
}

const SPONSORSHIPS_QUERY_KEY = ["admin", "sponsorships"] as const;

export function SponsorshipsList({ items }: SponsorshipsClientProps) {
	const queryClient = useQueryClient();

	const { data = [] } = useQuery({
		queryKey: SPONSORSHIPS_QUERY_KEY,
		queryFn: fetchAdminSponsorshipsAction,
		initialData: items,
	});

	function patchCache(updater: (prev: SponsorshipRow[]) => SponsorshipRow[]) {
		queryClient.setQueryData<SponsorshipRow[]>(SPONSORSHIPS_QUERY_KEY, (prev) =>
			updater(prev ?? [])
		);
	}

	function invalidate() {
		queryClient.invalidateQueries({ queryKey: SPONSORSHIPS_QUERY_KEY });
	}

	const [bulkBusy, setBulkBusy] = useState(false);

	const counts = data.reduce(
		(acc, s) => {
			const key = s.slot as keyof typeof acc;
			if (key in acc) {
				acc[key] += 1;
			}
			return acc;
		},
		{ starter: 0, newsletter: 0, platinum: 0, spotlight: 0 }
	);

	const grid = useDataGrid<SponsorshipRow>({
		data,
		columns: SPONSORSHIP_COLUMNS,
		rowHeight: "short",
		enableSearch: true,
		getRowId: (row) => row._id,
	});

	const selectedRows = grid.table.getSelectedRowModel().rows;
	const selectedIds = selectedRows.map((r) => r.original._id);

	async function doBulkApprove(ids: string[]) {
		patchCache((prev) =>
			prev.map((s) => (ids.includes(s._id) ? { ...s, status: "active" } : s))
		);
		const result = await bulkApproveSponsorshipsAction(ids);
		if (!result.ok) {
			invalidate();
			toast.error(result.error ?? "Failed");
			return;
		}
		toast.success(
			`Approved ${ids.length} sponsorship${ids.length === 1 ? "" : "s"}`
		);
	}

	async function doBulkCancel(ids: string[]) {
		patchCache((prev) =>
			prev.map((s) => (ids.includes(s._id) ? { ...s, status: "canceled" } : s))
		);
		const result = await bulkCancelSponsorshipsAction(ids);
		if (!result.ok) {
			invalidate();
			toast.error(result.error ?? "Failed");
			return;
		}
		toast.success(
			`Canceled ${ids.length} sponsorship${ids.length === 1 ? "" : "s"}`
		);
	}

	async function handleBulkAction(action: "approve" | "cancel") {
		if (!selectedIds.length) {
			return;
		}
		setBulkBusy(true);
		try {
			if (action === "approve") {
				await doBulkApprove(selectedIds);
			} else {
				await doBulkCancel(selectedIds);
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
					<DropdownMenuItem onClick={() => doBulkApprove([row._id])}>
						Approve
					</DropdownMenuItem>
					<DropdownMenuItem onClick={() => doBulkCancel([row._id])}>
						Cancel
					</DropdownMenuItem>
				</>
			);
		},
		// biome-ignore lint/correctness/useExhaustiveDependencies: handlers are stable refs defined in component scope
		[grid.table, doBulkApprove, doBulkCancel]
	);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
			<div className="flex items-center justify-between">
				<PageHeader title="Sponsorships" />
				<span className="text-foreground/40 text-sm">{data.length} total</span>
			</div>

			<div className="flex gap-2">
				{(
					[
						{
							key: "starter",
							label: "Starter",
							cls: "bg-blue-500/15 text-blue-400",
						},
						{
							key: "newsletter",
							label: "Newsletter",
							cls: "bg-purple-500/15 text-purple-400",
						},
						{
							key: "platinum",
							label: "Platinum",
							cls: "bg-foreground/10 text-foreground/70",
						},
						{
							key: "spotlight",
							label: "Spotlight",
							cls: "bg-emerald-500/15 text-emerald-400",
						},
					] as const
				).map(({ key, label, cls }) => (
					<Badge
						className={`border-transparent ${cls}`}
						key={key}
						variant="outline"
					>
						{label}: {counts[key]}
					</Badge>
				))}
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
							onClick={() => handleBulkAction("approve")}
							size="sm"
						>
							Approve
						</Button>
						<Button
							disabled={bulkBusy}
							onClick={() => handleBulkAction("cancel")}
							size="sm"
							variant="outline"
						>
							Cancel
						</Button>
					</div>
				)}
			</div>

			<DataGrid {...grid} contextMenuExtraItems={contextMenuExtraItems} fill />
		</div>
	);
}
