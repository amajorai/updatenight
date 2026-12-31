"use client";

import {
	type AdminBulkAction,
	AdminGridToolbar,
} from "@updatenight/ui/components/admin/admin-grid-toolbar";
import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	AdminPage,
	AdminPageHeader,
	AdminPageMeta,
} from "@updatenight/ui/components/admin/admin-page";
import {
	SPONSORSHIP_COLUMNS,
	SPONSORSHIP_SLOTS,
	type SponsorshipRow,
} from "@updatenight/ui/components/admin/sponsorships/sponsorships-columns";
import { Badge } from "@updatenight/ui/components/badge";
import { DropDrawerItem } from "@updatenight/ui/components/drop-drawer";
import { useAdminGrid } from "@updatenight/ui/hooks/admin/use-admin-grid";
import { useAdminRows } from "@updatenight/ui/hooks/admin/use-admin-rows";
import { useBulkRunner } from "@updatenight/ui/hooks/admin/use-bulk-runner";
import {
	type AdminActionResult,
	countLabel,
} from "@updatenight/ui/lib/admin/action-result";
import { rowAt, selectedRowIds } from "@updatenight/ui/lib/admin/grid-rows";
import { cn } from "@updatenight/ui/lib/utils";

/** The app's reads and writes for sponsorships. Without `bulkApprove` there is no Approve action. */
export interface SponsorshipsApi {
	bulkApprove?: (ids: string[]) => Promise<AdminActionResult>;
	bulkCancel: (ids: string[]) => Promise<AdminActionResult>;
	fetchAll: () => Promise<SponsorshipRow[]>;
}

const SPONSORSHIPS_QUERY_KEY = ["admin", "sponsorships"] as const;

function SlotCounts({ rows }: { rows: SponsorshipRow[] }) {
	return (
		<div className="flex gap-2">
			{SPONSORSHIP_SLOTS.map(({ badge, label, value }) => (
				<Badge
					className={cn("border-transparent", badge)}
					key={value}
					variant="outline"
				>
					{label}: {rows.filter((s) => s.slot === value).length}
				</Badge>
			))}
		</div>
	);
}

export function SponsorshipsView({
	api,
	items,
}: {
	api: SponsorshipsApi;
	items: SponsorshipRow[];
}) {
	const {
		grid: { DataGrid },
	} = useAdminKit();
	const sponsorships = useAdminRows<SponsorshipRow>({
		initialData: items,
		queryFn: api.fetchAll,
		queryKey: SPONSORSHIPS_QUERY_KEY,
	});
	const grid = useAdminGrid<SponsorshipRow>({
		columns: SPONSORSHIP_COLUMNS,
		data: sponsorships.rows,
		getRowId: (row) => row._id,
	});
	const bulk = useBulkRunner({
		onError: sponsorships.invalidate,
		onSettled: () => grid.table.resetRowSelection(),
	});
	const selectedIds = selectedRowIds(grid.table);

	function setStatus(
		ids: string[],
		status: string,
		verb: string,
		request: (ids: string[]) => Promise<AdminActionResult>
	) {
		return sponsorships.write({
			apply: (rows) =>
				rows.map((s) => (ids.includes(s._id) ? { ...s, status } : s)),
			failure: "Failed",
			request: () => request(ids),
			success: `${verb} ${countLabel(ids.length, "sponsorship")}`,
		});
	}
	const { bulkApprove, bulkCancel } = api;
	const approve = bulkApprove
		? (ids: string[]) => setStatus(ids, "active", "Approved", bulkApprove)
		: undefined;
	const cancel = (ids: string[]) =>
		setStatus(ids, "canceled", "Canceled", bulkCancel);

	const actions: AdminBulkAction[] = [];
	if (approve) {
		actions.push({
			label: "Approve",
			onClick: () => bulk.run(() => approve(selectedIds)),
		});
	}
	actions.push({
		label: "Cancel",
		variant: "secondary",
		onClick: () => bulk.run(() => cancel(selectedIds)),
	});

	function contextMenuExtraItems(rowIndex: number | null) {
		const row = rowAt(grid.table, rowIndex);
		if (!row) {
			return null;
		}
		return (
			<>
				{approve && (
					<DropDrawerItem onClick={() => approve([row._id])}>
						Approve
					</DropDrawerItem>
				)}
				<DropDrawerItem onClick={() => cancel([row._id])}>
					Cancel
				</DropDrawerItem>
			</>
		);
	}

	return (
		<AdminPage fill>
			<AdminPageHeader
				actions={
					<AdminPageMeta>{sponsorships.rows.length} total</AdminPageMeta>
				}
				title="Sponsorships"
			/>
			<SlotCounts rows={sponsorships.rows} />
			<AdminGridToolbar
				actions={actions}
				busy={bulk.busy}
				selectedCount={selectedIds.length}
				table={grid.table}
			/>
			<DataGrid
				{...grid}
				contextMenuExtraItems={contextMenuExtraItems}
				fill
				label="Sponsorships"
			/>
		</AdminPage>
	);
}
