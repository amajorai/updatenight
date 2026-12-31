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
	TOOL_REQUEST_COLUMNS,
	type ToolRequestRow,
} from "@updatenight/ui/components/admin/requests/requests-columns";
import {
	type ToolRequestReviewApi,
	ToolRequestReviewDialog,
} from "@updatenight/ui/components/admin/requests/tool-request-review-dialog";
import { Button } from "@updatenight/ui/components/button";
import { DropDrawerItem } from "@updatenight/ui/components/drop-drawer";
import { useAdminGrid } from "@updatenight/ui/hooks/admin/use-admin-grid";
import { useAdminRows } from "@updatenight/ui/hooks/admin/use-admin-rows";
import { useBulkRunner } from "@updatenight/ui/hooks/admin/use-bulk-runner";
import {
	type AdminActionResult,
	countLabel,
} from "@updatenight/ui/lib/admin/action-result";
import { rowAt, selectedRowIds } from "@updatenight/ui/lib/admin/grid-rows";
import {
	nextWaiting,
	waitingIds,
} from "@updatenight/ui/lib/admin/tool-requests";
import { CheckIcon, ExternalLinkIcon, ListChecksIcon } from "lucide-react";
import { useState } from "react";

/**
 * The app's writes for tool requests. Without `bulkDelete` there is no
 * Delete action; without `review` there is no review dialog.
 */
export interface ToolRequestsApi {
	bulkDelete?: (ids: string[]) => Promise<AdminActionResult>;
	bulkMarkReviewed: (ids: string[]) => Promise<AdminActionResult>;
	/** Reads the queue again; without it a refetch shows the first rows. */
	list?: () => Promise<ToolRequestRow[]>;
	/** Throws when the request could not be updated. */
	markReviewed: (id: string) => Promise<void>;
	review?: ToolRequestReviewApi;
}

const REQUESTS_QUERY_KEY = ["admin", "requests"] as const;

function withStatus(ids: string[], status: string) {
	return (rows: ToolRequestRow[]) =>
		rows.map((r) => (ids.includes(r._id) ? { ...r, status } : r));
}

export function ToolRequestsView({
	api,
	initialItems,
}: {
	api: ToolRequestsApi;
	initialItems: ToolRequestRow[];
}) {
	const {
		grid: { DataGrid },
		notify,
	} = useAdminKit();
	const requests = useAdminRows<ToolRequestRow>({
		initialData: initialItems,
		queryFn: async () => (api.list ? await api.list() : initialItems),
		queryKey: REQUESTS_QUERY_KEY,
	});
	const grid = useAdminGrid<ToolRequestRow>({
		columns: TOOL_REQUEST_COLUMNS,
		data: requests.rows,
		getRowId: (row) => row._id,
	});
	const bulk = useBulkRunner({
		onError: requests.invalidate,
		onSettled: () => grid.table.resetRowSelection(),
	});
	const selectedIds = selectedRowIds(grid.table);
	const [reviewingId, setReviewingId] = useState<string | null>(null);
	const reviewing =
		requests.rows.find((row) => row._id === reviewingId) ?? null;
	const { review } = api;

	function updateRow(id: string, patch: Partial<ToolRequestRow>) {
		requests.patch((rows) =>
			rows.map((row) => (row._id === id ? { ...row, ...patch } : row))
		);
	}

	async function handleMarkReviewed(id: string) {
		requests.patch(withStatus([id], "reviewed"));
		try {
			await api.markReviewed(id);
			notify.success("Marked reviewed");
		} catch {
			requests.patch(withStatus([id], "pending"));
			notify.error("Failed to update request.");
		}
	}

	async function markSelectedReviewed() {
		const ids = waitingIds(requests.rows, selectedIds);
		if (ids.length === 0) {
			notify.error("None of the selected requests is waiting for review.");
			return;
		}
		await requests.write({
			apply: withStatus(ids, "reviewed"),
			failure: "Failed",
			request: () => api.bulkMarkReviewed(ids),
			success: `Marked ${ids.length} reviewed`,
		});
	}

	const actions: AdminBulkAction[] = [
		{
			label: "Mark Reviewed",
			variant: "secondary",
			onClick: () => bulk.run(markSelectedReviewed),
		},
	];
	const { bulkDelete } = api;
	if (bulkDelete) {
		actions.push({
			label: "Delete",
			variant: "destructive",
			onClick: () =>
				bulk.run(
					() =>
						requests.write({
							apply: (rows) => rows.filter((r) => !selectedIds.includes(r._id)),
							failure: "Delete failed",
							request: () => bulkDelete(selectedIds),
							success: `Deleted ${countLabel(selectedIds.length, "request")}`,
						}),
					{
						title: `Delete ${countLabel(selectedIds.length, "tool request")}?`,
						description:
							"The selected tool requests are deleted permanently. This cannot be undone.",
						actionLabel: "Delete",
						destructive: true,
					}
				),
		});
	}

	function contextMenuExtraItems(rowIndex: number | null) {
		const row = rowAt(grid.table, rowIndex);
		if (!row) {
			return null;
		}
		return (
			<>
				{review && (
					<DropDrawerItem onClick={() => setReviewingId(row._id)}>
						<ListChecksIcon className="mr-2 size-3.5" />
						Review
					</DropDrawerItem>
				)}
				{row.status === "pending" && !review && (
					<DropDrawerItem onClick={() => handleMarkReviewed(row._id)}>
						<CheckIcon className="mr-2 size-3.5" />
						Mark reviewed
					</DropDrawerItem>
				)}
				<DropDrawerItem
					onClick={() => window.open(row.url, "_blank", "noopener,noreferrer")}
				>
					<ExternalLinkIcon className="mr-2 size-3.5" />
					Open URL
				</DropDrawerItem>
			</>
		);
	}

	const pending = requests.rows.filter((r) => r.status === "pending").length;
	const first = nextWaiting(requests.rows);
	return (
		<AdminPage fill>
			{bulk.confirmDialog}
			{review && (
				<ToolRequestReviewDialog
					api={review}
					nextAfter={(id) => nextWaiting(requests.current(), id)}
					onClose={() => setReviewingId(null)}
					onOpen={(row) => setReviewingId(row._id)}
					onUpdate={updateRow}
					row={reviewing}
				/>
			)}
			<AdminPageHeader
				actions={
					<>
						<AdminPageMeta>
							{pending} waiting · {requests.rows.length} total
						</AdminPageMeta>
						{review && first && (
							<Button
								onClick={() => setReviewingId(first._id)}
								size="sm"
								type="button"
							>
								Review next
							</Button>
						)}
					</>
				}
				title="Tool requests"
			/>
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
				label="Tool requests"
			/>
		</AdminPage>
	);
}
