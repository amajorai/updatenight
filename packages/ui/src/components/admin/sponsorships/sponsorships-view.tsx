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
	type FindTools,
	LinkToolDialog,
} from "@updatenight/ui/components/admin/sponsorships/link-tool-dialog";
import {
	SPONSORSHIP_COLUMNS,
	SPONSORSHIP_SLOTS,
	type SponsorshipRow,
	takesTool,
} from "@updatenight/ui/components/admin/sponsorships/sponsorships-columns";
import { Badge } from "@updatenight/ui/components/badge";
import { DropDrawerItem } from "@updatenight/ui/components/drop-drawer";
import type { ToolChoice } from "@updatenight/ui/components/tool-combobox";
import { useAdminGrid } from "@updatenight/ui/hooks/admin/use-admin-grid";
import { useAdminRows } from "@updatenight/ui/hooks/admin/use-admin-rows";
import { useBulkRunner } from "@updatenight/ui/hooks/admin/use-bulk-runner";
import {
	type AdminActionResult,
	countLabel,
} from "@updatenight/ui/lib/admin/action-result";
import { rowAt, selectedRowIds } from "@updatenight/ui/lib/admin/grid-rows";
import { useState } from "react";

/**
 * The app's reads and writes for sponsorships. Without `bulkApprove` there is
 * no Approve action, and without `linkTool` no way to pick a tool.
 */
export interface SponsorshipsApi {
	bulkApprove?: (ids: string[]) => Promise<AdminActionResult>;
	bulkCancel: (ids: string[]) => Promise<AdminActionResult>;
	fetchAll: () => Promise<SponsorshipRow[]>;
	linkTool?: (id: string, entryId: string) => Promise<AdminActionResult>;
}

const SPONSORSHIPS_QUERY_KEY = ["admin", "sponsorships"] as const;

function SlotCounts({ rows }: { rows: SponsorshipRow[] }) {
	return (
		<div className="flex gap-2">
			{SPONSORSHIP_SLOTS.map(({ label, value }) => (
				<Badge key={value}>
					{label}: {rows.filter((s) => s.slot === value).length}
				</Badge>
			))}
		</div>
	);
}

const linkLabel = (row: SponsorshipRow) =>
	row.entryId ? "Change tool" : "Link tool";

export function SponsorshipsView({
	api,
	findTools,
	items,
}: {
	api: SponsorshipsApi;
	/** The search behind the tool field. */
	findTools?: FindTools;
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
	const [linking, setLinking] = useState<SponsorshipRow | null>(null);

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
	const { bulkApprove, bulkCancel, linkTool } = api;
	const canLink = (row: SponsorshipRow) =>
		Boolean(linkTool && findTools) && takesTool(row);

	async function link(
		row: SponsorshipRow,
		{ id, name }: ToolChoice
	): Promise<boolean> {
		if (!linkTool) {
			return false;
		}
		return await sponsorships.write({
			apply: (rows) =>
				rows.map((s) =>
					s._id === row._id ? { ...s, entryId: id, entryName: name } : s
				),
			failure: "The tool was not linked.",
			request: () => linkTool(row._id, id),
			success: `Linked ${name}`,
		});
	}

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

	const chosen =
		selectedIds.length === 1
			? sponsorships.rows.find((row) => row._id === selectedIds[0])
			: undefined;
	if (chosen && canLink(chosen)) {
		actions.push({
			label: linkLabel(chosen),
			variant: "secondary",
			onClick: () => setLinking(chosen),
		});
	}

	function contextMenuExtraItems(rowIndex: number | null) {
		const row = rowAt(grid.table, rowIndex);
		if (!row) {
			return null;
		}
		return (
			<>
				{canLink(row) && (
					<DropDrawerItem onClick={() => setLinking(row)}>
						{linkLabel(row)}
					</DropDrawerItem>
				)}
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
			{findTools && (
				<LinkToolDialog
					findTools={findTools}
					onClose={() => setLinking(null)}
					onLink={link}
					row={linking}
				/>
			)}
		</AdminPage>
	);
}
