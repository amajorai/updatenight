"use client";

import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@updatenight/ui/components/badge";
import { DropdownMenuItem } from "@updatenight/ui/components/dropdown-menu";
import { useCallback } from "react";
import { sileo } from "sileo";
import { DataGrid } from "@/src/components/data-grid/data-grid";
import { DataGridFilterMenu } from "@/src/components/data-grid/data-grid-filter-menu";
import { getDataGridSelectColumn } from "@/src/components/data-grid/data-grid-select-column";
import { DataGridSortMenu } from "@/src/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@/src/components/data-grid/data-grid-view-menu";
import { useDataGrid } from "@/src/hooks/use-data-grid";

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
				{getValue() ? new Date(getValue() as string).toLocaleDateString() : "—"}
			</span>
		),
	},
	{
		accessorKey: "endsAt",
		header: "Ends",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{getValue() ? new Date(getValue() as string).toLocaleDateString() : "—"}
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
					{v ? `${v.slice(0, 14)}…` : "—"}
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

export function SponsorshipsList({ items }: SponsorshipsClientProps) {
	const { data = [] } = useQuery({
		queryKey: ["admin", "sponsorships"],
		queryFn: async () => items ?? [],
		initialData: items,
	});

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
				<DropdownMenuItem
					onSelect={() => {
						sileo.info({ title: "Contact admin to cancel sponsorship." });
					}}
				>
					Cancel
				</DropdownMenuItem>
			);
		},
		[grid.table]
	);

	return (
		<div className="flex flex-col gap-4 p-4">
			<div className="flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Sponsorships</h1>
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
			</div>

			<DataGrid
				{...grid}
				contextMenuExtraItems={contextMenuExtraItems}
				height={600}
			/>
		</div>
	);
}
