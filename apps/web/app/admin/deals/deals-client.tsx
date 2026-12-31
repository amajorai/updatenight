"use client";

import type { ColumnDef } from "@tanstack/react-table";
import type { DealStatus } from "@updatenight/types";
import {
	AdminPageHeader as PageHeader,
	AdminPageMeta as PageMeta,
} from "@updatenight/ui/components/admin/admin-page";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { DataGrid } from "@updatenight/ui/components/data-grid/data-grid";
import { getDataGridSelectColumn } from "@updatenight/ui/components/data-grid/data-grid-select-column";
import { DataGridSortMenu } from "@updatenight/ui/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@updatenight/ui/components/data-grid/data-grid-view-menu";
import { DataGridFilterMenu } from "@updatenight/ui/components/data-grid/filter/data-grid-filter-menu";
import { DropDrawerItem } from "@updatenight/ui/components/drop-drawer";
import { EmptyState } from "@updatenight/ui/components/empty";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import {
	type AdminCampaignRow,
	type AdminDealRow,
	COUNTRY_OPTIONS,
	DEAL_SOURCE_OPTIONS,
	DEAL_STATUS_OPTIONS,
	type DealFilters,
	type DealRejectStatus,
	dealFiltersToQuery,
	dealsForBulkAction,
	FEATURED_LABELS,
	filterDeals,
	formatCountries,
	publicDealPreviewHref,
} from "@/src/lib/deals-admin";
import { guardActions } from "@/src/lib/two-step/confirm";
import { bulkDealStatusAction, fetchAdminDealsAction } from "./actions";

// The API may ask for a second step before it does these.
const guarded = guardActions({ bulkDealStatusAction, fetchAdminDealsAction });

type BulkAction = "publish" | DealRejectStatus;

const STATUS_CLASS: Record<DealStatus, string> = {
	draft: "bg-amber-500/10 text-amber-800 dark:text-amber-400",
	published: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-400",
	expired: "bg-foreground/5 text-foreground/60",
};

const BULK_TARGET: Record<BulkAction, DealStatus> = {
	publish: "published",
	draft: "draft",
	expired: "expired",
};

const BULK_DONE: Record<BulkAction, string> = {
	publish: "Published",
	draft: "Rejected to draft",
	expired: "Rejected as expired",
};

const LINK_CLASS =
	"text-foreground underline-offset-4 hover:underline focus-visible:underline";

function plural(count: number, word: string): string {
	return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function buildColumns(
	campaignsById: Map<string, AdminCampaignRow>
): ColumnDef<AdminDealRow>[] {
	return [
		getDataGridSelectColumn<AdminDealRow>(),
		{
			id: "merchant",
			accessorKey: "merchantName",
			header: () => <span className="text-sm">Merchant</span>,
			size: 220,
			meta: { label: "Merchant" },
			cell: ({ row }) => (
				<div className="flex min-w-0 flex-col">
					<Link
						className={`truncate font-medium text-sm ${LINK_CLASS}`}
						href={`/admin/deals/${encodeURIComponent(row.original._id)}`}
					>
						{row.original.merchantName}
					</Link>
					<span className="truncate text-muted-foreground text-xs">
						{row.original.headline}
					</span>
				</div>
			),
		},
		{
			accessorKey: "status",
			header: "Status",
			size: 110,
			meta: {
				cell: {
					variant: "select",
					options: DEAL_STATUS_OPTIONS.map((option) => ({ ...option })),
				},
			},
		},
		{
			accessorKey: "source",
			header: "Source",
			size: 100,
			meta: {
				cell: {
					variant: "select",
					options: DEAL_SOURCE_OPTIONS.map((option) => ({ ...option })),
				},
			},
		},
		{
			id: "campaign",
			accessorFn: (row) => campaignsById.get(row.campaignId)?.name ?? "Unknown",
			header: "Campaign",
			size: 160,
			meta: { cell: { variant: "short-text" } },
		},
		{
			id: "countries",
			accessorFn: (row) => formatCountries(row.countries),
			header: "Countries",
			size: 130,
			meta: { cell: { variant: "short-text" } },
		},
		{
			id: "discount",
			accessorFn: (row) =>
				row.discountPercent === undefined ? "" : `${row.discountPercent}%`,
			header: "Discount",
			size: 90,
			meta: { cell: { variant: "short-text" } },
		},
		{
			id: "featured",
			accessorFn: (row) => FEATURED_LABELS[row.featured] ?? row.featured,
			header: "Featured",
			size: 110,
			meta: { cell: { variant: "short-text" } },
		},
		{
			id: "dates",
			accessorFn: (row) => row.startsAt,
			header: () => <span className="text-sm">Runs</span>,
			size: 200,
			meta: { label: "Runs" },
			cell: ({ row }) => (
				<span className="text-sm">
					<LocalTime
						fallback="None"
						format="date"
						value={row.original.startsAt}
					/>{" "}
					to{" "}
					<LocalTime
						fallback="None"
						format="date"
						value={row.original.endsAt}
					/>
				</span>
			),
		},
		{
			id: "check",
			accessorFn: (row) => row.sourcePageUrl ?? "",
			header: () => <span className="text-sm">Check</span>,
			size: 190,
			enableSorting: false,
			meta: { label: "Check" },
			cell: ({ row }) => {
				const deal = row.original;
				const campaign = campaignsById.get(deal.campaignId);
				return (
					<div className="flex flex-wrap items-center gap-x-3 text-xs">
						{deal.sourcePageUrl ? (
							<a
								className={LINK_CLASS}
								href={deal.sourcePageUrl}
								rel="noopener noreferrer nofollow"
								target="_blank"
								title={deal.sourcePageUrl}
							>
								Source page
							</a>
						) : null}
						<a
							className={LINK_CLASS}
							href={deal.dealUrl}
							rel="noopener noreferrer nofollow"
							target="_blank"
						>
							Deal link
						</a>
						<a
							className={LINK_CLASS}
							href={publicDealPreviewHref(deal, campaign?.slug)}
							rel="noopener noreferrer"
							target="_blank"
						>
							Preview
						</a>
					</div>
				);
			},
		},
	];
}

function FilterSelect({
	id,
	label,
	onChange,
	options,
	value,
}: {
	id: string;
	label: string;
	onChange: (value: string) => void;
	options: readonly { label: string; value: string }[];
	value: string;
}) {
	return (
		<div className="flex flex-col gap-1">
			<label className="text-muted-foreground text-xs" htmlFor={id}>
				{label}
			</label>
			<NativeSelect
				id={id}
				onChange={(event) => onChange(event.target.value)}
				size="sm"
				value={value}
			>
				<NativeSelectOption value="">All</NativeSelectOption>
				{options.map((option) => (
					<NativeSelectOption key={option.value} value={option.value}>
						{option.label}
					</NativeSelectOption>
				))}
			</NativeSelect>
		</div>
	);
}

export function AdminDealsClient({
	campaigns,
	filters,
	initialDeals,
}: {
	campaigns: AdminCampaignRow[];
	filters: DealFilters;
	initialDeals: AdminDealRow[];
}) {
	const router = useRouter();
	const [deals, setDeals] = useState(initialDeals);
	const [bulkBusy, setBulkBusy] = useState(false);

	const campaignsById = useMemo(
		() => new Map(campaigns.map((campaign) => [campaign._id, campaign])),
		[campaigns]
	);
	const columns = useMemo(() => buildColumns(campaignsById), [campaignsById]);
	// The API already filtered by status and campaign (id or slug).
	const shown = useMemo(
		() =>
			filterDeals(deals, { country: filters.country, source: filters.source }),
		[deals, filters.country, filters.source]
	);

	const grid = useDataGrid<AdminDealRow>({
		data: shown,
		columns,
		readOnly: true,
		rowHeight: "medium",
		enableSearch: true,
		getRowId: (row) => row._id,
	});

	const selectedIds = grid.table
		.getSelectedRowModel()
		.rows.map((row) => row.original._id);

	function setFilter(key: keyof DealFilters, value: string) {
		// dealFiltersToQuery leaves out empty values, so "" clears a filter.
		const next = { ...filters, [key]: value || undefined } as DealFilters;
		router.push(`/admin/deals${dealFiltersToQuery(next)}`);
	}

	async function runBulk(action: BulkAction, ids: string[]) {
		const targets = dealsForBulkAction(deals, ids, action);
		if (targets.length === 0) {
			toast.info(
				"Nothing to change: the selected deals already have that status."
			);
			return;
		}
		setBulkBusy(true);
		try {
			const result = await guarded.bulkDealStatusAction(targets, action);
			const done = targets.filter((id) => !result.failed.includes(id));
			const status = BULK_TARGET[action];
			setDeals((current) =>
				current.map((deal) =>
					done.includes(deal._id) ? { ...deal, status } : deal
				)
			);
			if (done.length > 0) {
				toast.success(`${BULK_DONE[action]}: ${plural(done.length, "deal")}`);
			}
			if (result.failed.length > 0) {
				toast.error(
					`${plural(result.failed.length, "deal")} could not be changed. Reloading the list.`
				);
				setDeals(
					await guarded.fetchAdminDealsAction({
						campaign: filters.campaign,
						status: filters.status,
					})
				);
			}
			grid.table.resetRowSelection();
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
					<DropDrawerItem onClick={() => runBulk("publish", [row._id])}>
						Publish
					</DropDrawerItem>
					<DropDrawerItem onClick={() => runBulk("draft", [row._id])}>
						Reject to draft
					</DropDrawerItem>
					<DropDrawerItem onClick={() => runBulk("expired", [row._id])}>
						Reject as expired
					</DropDrawerItem>
				</>
			);
		},
		// biome-ignore lint/correctness/useExhaustiveDependencies: runBulk is defined in component scope
		[grid.table, runBulk]
	);

	const counts = shown.reduce(
		(acc, deal) => {
			if (deal.status in acc) {
				acc[deal.status] += 1;
			}
			return acc;
		},
		{ draft: 0, published: 0, expired: 0 } as Record<DealStatus, number>
	);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-6">
			<PageHeader
				actions={<PageMeta>{plural(shown.length, "deal")} shown</PageMeta>}
				subtitle="Review scraped, owner and member deals before they go live. Open the source page to check the discount."
				title="Deals"
			/>

			<div className="flex flex-wrap items-end gap-3">
				<FilterSelect
					id="deals-filter-status"
					label="Status"
					onChange={(value) => setFilter("status", value)}
					options={DEAL_STATUS_OPTIONS}
					value={filters.status ?? ""}
				/>
				<FilterSelect
					id="deals-filter-campaign"
					label="Campaign"
					onChange={(value) => setFilter("campaign", value)}
					options={campaigns.map((campaign) => ({
						label: campaign.name,
						value: campaign._id,
					}))}
					value={filters.campaign ?? ""}
				/>
				<FilterSelect
					id="deals-filter-source"
					label="Source"
					onChange={(value) => setFilter("source", value)}
					options={DEAL_SOURCE_OPTIONS}
					value={filters.source ?? ""}
				/>
				<FilterSelect
					id="deals-filter-country"
					label="Country (includes Worldwide deals)"
					onChange={(value) => setFilter("country", value)}
					options={COUNTRY_OPTIONS}
					value={filters.country ?? ""}
				/>
				{Object.keys(filters).length > 0 ? (
					<Button
						onClick={() => router.push("/admin/deals")}
						size="sm"
						variant="ghost"
					>
						Clear filters
					</Button>
				) : null}
			</div>

			<div className="flex flex-wrap gap-2">
				{DEAL_STATUS_OPTIONS.map((option) => (
					<Badge
						className={`border-transparent ${STATUS_CLASS[option.value]}`}
						key={option.value}
						variant="outline"
					>
						{option.label}: {counts[option.value]}
					</Badge>
				))}
			</div>

			{shown.length === 0 ? (
				<EmptyState
					description="No deal matches these filters. Scraped, owner and member deals arrive here as drafts."
					title="No deals"
				/>
			) : (
				<>
					<div className="flex flex-wrap items-center gap-2">
						<DataGridFilterMenu table={grid.table} />
						<DataGridSortMenu table={grid.table} />
						<DataGridViewMenu table={grid.table} />
						{selectedIds.length > 0 && (
							<div
								className="ml-auto flex flex-wrap items-center gap-2"
								data-grid-action-bar
							>
								<span className="text-muted-foreground text-sm">
									{selectedIds.length} selected
								</span>
								<Button
									disabled={bulkBusy}
									onClick={() => runBulk("publish", selectedIds)}
									size="sm"
								>
									Publish
								</Button>
								<Button
									disabled={bulkBusy}
									onClick={() => runBulk("draft", selectedIds)}
									size="sm"
									variant="secondary"
								>
									Reject to draft
								</Button>
								<Button
									disabled={bulkBusy}
									onClick={() => runBulk("expired", selectedIds)}
									size="sm"
									variant="secondary"
								>
									Reject as expired
								</Button>
							</div>
						)}
					</div>
					<DataGrid
						{...grid}
						contextMenuExtraItems={contextMenuExtraItems}
						fill
						label="Deals"
					/>
				</>
			)}
		</div>
	);
}
