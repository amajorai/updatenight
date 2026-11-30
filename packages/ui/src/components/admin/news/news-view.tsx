"use client";

import {
	type AdminBulkAction,
	AdminGridToolbar,
} from "@updatenight/ui/components/admin/admin-grid-toolbar";
import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import { NEWS_COLUMNS } from "@updatenight/ui/components/admin/news/news-columns";
import {
	CreateNewsDialog,
	EditNewsDialog,
} from "@updatenight/ui/components/admin/news/news-dialogs";
import {
	type NewsRowActions,
	NewsRowMenuItems,
} from "@updatenight/ui/components/admin/news/news-row-menu";
import { Button } from "@updatenight/ui/components/button";
import { useAdminFormSubmit } from "@updatenight/ui/hooks/admin/use-admin-form-submit";
import { useAdminGrid } from "@updatenight/ui/hooks/admin/use-admin-grid";
import { useAdminRows } from "@updatenight/ui/hooks/admin/use-admin-rows";
import { useAdminTask } from "@updatenight/ui/hooks/admin/use-admin-task";
import { useBulkRunner } from "@updatenight/ui/hooks/admin/use-bulk-runner";
import {
	type AdminActionResult,
	countLabel,
} from "@updatenight/ui/lib/admin/action-result";
import { rowAt, selectedRowIds } from "@updatenight/ui/lib/admin/grid-rows";
import {
	type NewsInput,
	type NewsRow,
	type NewsStatus,
	newsGridPatch,
} from "@updatenight/ui/lib/admin/news";
import { useState } from "react";

/**
 * The app's reads and writes for news. `aiProcessing` says how the process
 * calls work: "background" starts the AI run and returns (the rows show it
 * running and are refetched later), "inline" returns once the run is done.
 */
export interface NewsApi {
	aiProcessing: "background" | "inline";
	bulkDelete: (ids: string[]) => Promise<AdminActionResult>;
	bulkProcess: (ids: string[]) => Promise<AdminActionResult>;
	bulkPublish: (ids: string[]) => Promise<AdminActionResult>;
	create: (input: NewsInput) => Promise<AdminActionResult>;
	fetchAll: () => Promise<NewsRow[]>;
	process: (id: string) => Promise<AdminActionResult>;
	publish: (id: string) => Promise<AdminActionResult>;
	remove: (id: string) => Promise<AdminActionResult>;
	unpublish: (id: string) => Promise<AdminActionResult>;
	update: (id: string, patch: Partial<NewsInput>) => Promise<AdminActionResult>;
}

const NEWS_QUERY_KEY = ["admin", "news"] as const;

/** How long a background AI run takes before the rows are refetched. */
const BACKGROUND_PROCESS_MS = 55_000;

function withAiProcessed(ids: string[], aiProcessed: NewsRow["aiProcessed"]) {
	return (rows: NewsRow[]) =>
		rows.map((r) => (ids.includes(r._id) ? { ...r, aiProcessed } : r));
}

export function NewsView({
	api,
	initialItems,
}: {
	api: NewsApi;
	initialItems?: NewsRow[];
}) {
	const {
		grid: { DataGrid },
		notify,
		PageHeader,
	} = useAdminKit();
	const runTask = useAdminTask();
	const news = useAdminRows<NewsRow>({
		initialData: initialItems,
		queryFn: api.fetchAll,
		queryKey: NEWS_QUERY_KEY,
	});
	const form = useAdminFormSubmit(news.invalidate);
	const [createOpen, setCreateOpen] = useState(false);
	const [editItem, setEditItem] = useState<NewsRow | null>(null);
	const [processingId, setProcessingId] = useState<string | null>(null);

	const removeRows = (ids: string[]) =>
		news.write({
			apply: (rows) => rows.filter((r) => !ids.includes(r._id)),
			failure: "Failed",
			request: () => api.bulkDelete(ids),
			success: `Deleted ${ids.length}`,
		});

	const grid = useAdminGrid<NewsRow>({
		columns: NEWS_COLUMNS,
		data: news.rows,
		getRowId: (row) => row._id,
		onDataChange: async (newData) => {
			const previous = news.current();
			const tasks: Promise<unknown>[] = [];
			for (const row of newData) {
				const before = previous.find((r) => r._id === row._id);
				const patch = before ? newsGridPatch(before, row) : {};
				if (Object.keys(patch).length > 0) {
					tasks.push(api.update(row._id, patch));
				}
			}
			news.replace(newData);
			if (tasks.length > 0) {
				await Promise.all(tasks);
				notify.success("Saved");
				news.invalidate();
			}
		},
		onRowsDelete: (rows) => removeRows(rows.map((r) => r._id)),
	});
	const bulk = useBulkRunner({
		onError: news.invalidate,
		onSettled: () => grid.table.resetRowSelection(),
	});
	const selectedIds = selectedRowIds(grid.table);

	/** Runs the AI over `ids`; see NewsApi.aiProcessing. */
	async function processRows(
		ids: string[],
		request: () => Promise<AdminActionResult>,
		messages: { done: string; failure: string; started: string }
	) {
		if (api.aiProcessing === "background") {
			const ok = await news.write({
				apply: withAiProcessed(ids, "processing"),
				failure: messages.failure,
				request,
				success: messages.started,
			});
			if (ok) {
				setTimeout(news.invalidate, BACKGROUND_PROCESS_MS);
			}
			return;
		}
		const ok = await runTask(request, {
			failure: messages.failure,
			success: messages.done,
		});
		if (ok) {
			news.patch(withAiProcessed(ids, true));
		}
	}

	async function processOne(id: string) {
		setProcessingId(id);
		try {
			await processRows([id], () => api.process(id), {
				done: "AI processed",
				failure: "Process failed",
				started: "Processing…",
			});
		} finally {
			setProcessingId(null);
		}
	}

	const rowActions: NewsRowActions = {
		edit: (row) => {
			form.setError(null);
			setEditItem(row);
		},
		process: processOne,
		processingId,
		remove: async (row) => {
			const confirmed = await bulk.confirm({
				title: `Delete "${row.title}"?`,
				description:
					"This news item is deleted permanently. This cannot be undone.",
				actionLabel: "Delete news item",
				destructive: true,
			});
			if (confirmed) {
				await news.write({
					apply: (rows) => rows.filter((r) => r._id !== row._id),
					failure: "Failed",
					request: () => api.remove(row._id),
					success: "Deleted",
				});
			}
		},
		setStatus: (row, status: NewsStatus) =>
			news.write({
				apply: (rows) =>
					rows.map((r) => (r._id === row._id ? { ...r, status } : r)),
				failure: "Failed",
				request: () =>
					status === "published"
						? api.publish(row._id)
						: api.unpublish(row._id),
				success: status === "published" ? "Published" : "Unpublished",
			}),
	};

	const actions: AdminBulkAction[] = [
		{
			label: "Process AI",
			variant: "outline",
			onClick: () =>
				bulk.run(() =>
					processRows(selectedIds, () => api.bulkProcess(selectedIds), {
						done: `Processed ${selectedIds.length}`,
						failure: "Failed",
						started: `Processing ${selectedIds.length}…`,
					})
				),
		},
		{
			label: "Publish",
			onClick: () =>
				bulk.run(() =>
					news.write({
						apply: (rows) =>
							rows.map((r) =>
								selectedIds.includes(r._id) ? { ...r, status: "published" } : r
							),
						failure: "Failed",
						request: () => api.bulkPublish(selectedIds),
						success: `Published ${selectedIds.length}`,
					})
				),
		},
		{
			label: "Delete",
			variant: "destructive",
			onClick: () =>
				bulk.run(() => removeRows(selectedIds), {
					title: `Delete ${countLabel(selectedIds.length, "news item")}?`,
					description:
						"The selected news items are deleted permanently. This cannot be undone.",
					actionLabel: "Delete",
					destructive: true,
				}),
		},
	];

	function contextMenuExtraItems(rowIndex: number | null) {
		const row = rowAt(grid.table, rowIndex);
		return row ? <NewsRowMenuItems actions={rowActions} row={row} /> : null;
	}

	function closeCreate() {
		setCreateOpen(false);
		form.setError(null);
	}
	function closeEdit() {
		setEditItem(null);
		form.setError(null);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
			{bulk.confirmDialog}
			<div className="flex items-center justify-between">
				<PageHeader title="News" />
				<Button
					onClick={() => {
						form.setError(null);
						setCreateOpen(true);
					}}
					size="sm"
				>
					+ New item
				</Button>
			</div>

			<AdminGridToolbar
				actions={actions}
				busy={bulk.busy}
				selectedCount={selectedIds.length}
				table={grid.table}
			/>

			<DataGrid {...grid} contextMenuExtraItems={contextMenuExtraItems} fill />

			<CreateNewsDialog
				error={form.error}
				onClose={closeCreate}
				onSubmit={(values) =>
					form.submit(() => api.create(values), {
						close: () => setCreateOpen(false),
						success: "Created",
					})
				}
				open={createOpen}
				saving={form.saving}
			/>
			<EditNewsDialog
				error={form.error}
				item={editItem}
				onClose={closeEdit}
				onSubmit={async (values) => {
					if (editItem) {
						await form.submit(() => api.update(editItem._id, values), {
							close: () => setEditItem(null),
							success: "Updated",
						});
					}
				}}
				saving={form.saving}
			/>
		</div>
	);
}
