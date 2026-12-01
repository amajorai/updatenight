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
import { DropdownMenuItem } from "@updatenight/ui/components/dropdown-menu";
import { useAdminGrid } from "@updatenight/ui/hooks/admin/use-admin-grid";
import { useAdminRows } from "@updatenight/ui/hooks/admin/use-admin-rows";
import { useBulkRunner } from "@updatenight/ui/hooks/admin/use-bulk-runner";
import {
	type AdminActionResult,
	countLabel,
} from "@updatenight/ui/lib/admin/action-result";
import { rowAt, selectedRowIds } from "@updatenight/ui/lib/admin/grid-rows";
import { CheckIcon } from "lucide-react";

/** The app's writes for tool requests. Without `bulkDelete` there is no Delete action. */
export interface ToolRequestsApi {
	bulkDelete?: (ids: string[]) => Promise<AdminActionResult>;
	bulkMarkReviewed: (ids: string[]) => Promise<AdminActionResult>;
	/** Throws when the request could not be updated. */
	markReviewed: (id: string) => Promise<void>;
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
		queryFn: async () => initialItems,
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

	const actions: AdminBulkAction[] = [
		{
			label: "Mark Reviewed",
			variant: "secondary",
			onClick: () =>
				bulk.run(() =>
					requests.write({
						apply: withStatus(selectedIds, "reviewed"),
						failure: "Failed",
						request: () => api.bulkMarkReviewed(selectedIds),
						success: `Marked ${selectedIds.length} reviewed`,
					})
				),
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
				{row.status === "pending" && (
					<DropdownMenuItem onClick={() => handleMarkReviewed(row._id)}>
						<CheckIcon className="mr-2 size-3.5" />
						Mark reviewed
					</DropdownMenuItem>
				)}
				<DropdownMenuItem
					onClick={() => window.open(row.url, "_blank", "noopener,noreferrer")}
				>
					Open URL
				</DropdownMenuItem>
			</>
		);
	}

	const pending = requests.rows.filter((r) => r.status === "pending").length;
	return (
		<AdminPage fill>
			{bulk.confirmDialog}
			<AdminPageHeader
				actions={
					<AdminPageMeta>
						{pending} pending · {requests.rows.length} total
					</AdminPageMeta>
				}
				title="Tool requests"
			/>
			<AdminGridToolbar
				actions={actions}
				busy={bulk.busy}
				selectedCount={selectedIds.length}
				table={grid.table}
			/>
			<DataGrid {...grid} contextMenuExtraItems={contextMenuExtraItems} fill />
		</AdminPage>
	);
}
