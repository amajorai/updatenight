"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@updatenight/ui/components/badge";
import { DataGrid } from "@updatenight/ui/components/data-grid/data-grid";
import { getDataGridSelectColumn } from "@updatenight/ui/components/data-grid/data-grid-select-column";
import { DataGridSortMenu } from "@updatenight/ui/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@updatenight/ui/components/data-grid/data-grid-view-menu";
import { DataGridFilterMenu } from "@updatenight/ui/components/data-grid/filter/data-grid-filter-menu";
import { DropdownMenuItem } from "@updatenight/ui/components/dropdown-menu";
import { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import { useCallback } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/src/components/page-header";
import type { BrandClaimRow } from "./actions";
import {
	approveClaimAction,
	fetchBrandClaimsAction,
	rejectClaimAction,
} from "./actions";

const CLAIMS_QUERY_KEY = ["admin", "brand-claims"] as const;

const STATUS_COLORS: Record<string, string> = {
	pending: "bg-yellow-500/15 text-yellow-400",
	approved: "bg-emerald-500/15 text-emerald-400",
	rejected: "bg-destructive/15 text-destructive",
};

const CLAIMS_COLUMNS: ColumnDef<BrandClaimRow>[] = [
	getDataGridSelectColumn<BrandClaimRow>(),
	{
		accessorKey: "status",
		header: "Status",
		size: 100,
		cell: ({ getValue }) => {
			const v = getValue() as string;
			return (
				<span className="px-2">
					<Badge
						className={`border-transparent ${STATUS_COLORS[v] ?? ""}`}
						variant="outline"
					>
						{v}
					</Badge>
				</span>
			);
		},
	},
	{
		accessorKey: "brandName",
		header: "Publisher",
		size: 180,
		cell: ({ getValue, row }) => (
			<a
				className="px-2 text-sm hover:underline"
				href={`/publishers/${row.original.brandSlug}`}
				rel="noopener noreferrer"
				target="_blank"
			>
				{getValue() as string}
			</a>
		),
	},
	{
		accessorKey: "orgId",
		header: "Org ID",
		size: 200,
		cell: ({ getValue }) => (
			<span className="px-2 font-mono text-muted-foreground text-xs">
				{(getValue() as string).slice(0, 20)}…
			</span>
		),
	},
	{
		accessorKey: "userId",
		header: "User ID",
		size: 140,
		cell: ({ getValue }) => (
			<span className="px-2 font-mono text-muted-foreground text-xs">
				{(getValue() as string).slice(-10)}
			</span>
		),
	},
	{
		accessorKey: "note",
		header: "Note",
		size: 220,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string | undefined) ?? "None"}
			</span>
		),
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

export function BrandClaimsList({ items }: { items: BrandClaimRow[] }) {
	const queryClient = useQueryClient();

	const { data = [] } = useQuery({
		queryKey: CLAIMS_QUERY_KEY,
		queryFn: fetchBrandClaimsAction,
		initialData: items,
	});

	function patchCache(updater: (prev: BrandClaimRow[]) => BrandClaimRow[]) {
		queryClient.setQueryData<BrandClaimRow[]>(CLAIMS_QUERY_KEY, (prev) =>
			updater(prev ?? [])
		);
	}

	function invalidate() {
		queryClient.invalidateQueries({ queryKey: CLAIMS_QUERY_KEY });
	}

	const grid = useDataGrid<BrandClaimRow>({
		data,
		columns: CLAIMS_COLUMNS,
		rowHeight: "short",
		enableSearch: true,
		getRowId: (row) => row._id,
	});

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
						<>
							<DropdownMenuItem
								onClick={async () => {
									patchCache((prev) =>
										prev.map((c) =>
											c._id === row._id ? { ...c, status: "approved" } : c
										)
									);
									const result = await approveClaimAction(row._id);
									if (!result.ok) {
										invalidate();
										toast.error(result.error ?? "Approve failed.");
										return;
									}
									toast.success("Claim approved. Publisher linked.");
								}}
							>
								Approve
							</DropdownMenuItem>
							<DropdownMenuItem
								onClick={async () => {
									patchCache((prev) =>
										prev.map((c) =>
											c._id === row._id ? { ...c, status: "rejected" } : c
										)
									);
									const result = await rejectClaimAction(row._id);
									if (!result.ok) {
										invalidate();
										toast.error(result.error ?? "Reject failed.");
										return;
									}
									toast.success("Claim rejected.");
								}}
								variant="destructive"
							>
								Reject
							</DropdownMenuItem>
						</>
					)}
				</>
			);
		},
		// biome-ignore lint/correctness/useExhaustiveDependencies: handlers are stable refs defined in component scope
		[grid.table, patchCache, invalidate]
	);

	const pending = data.filter((c) => c.status === "pending").length;

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
			<div className="flex items-center justify-between">
				<PageHeader title="Publisher claims" />
				<span className="text-foreground/40 text-sm">
					{pending} pending · {data.length} total
				</span>
			</div>
			<div className="flex items-center gap-2">
				<DataGridFilterMenu table={grid.table} />
				<DataGridSortMenu table={grid.table} />
				<DataGridViewMenu table={grid.table} />
			</div>
			<DataGrid {...grid} contextMenuExtraItems={contextMenuExtraItems} fill />
		</div>
	);
}
