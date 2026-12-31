"use client";

import {
	type AdminBulkAction,
	AdminGridToolbar,
} from "@updatenight/ui/components/admin/admin-grid-toolbar";
import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	AdminPage,
	AdminPageHeader,
} from "@updatenight/ui/components/admin/admin-page";
import { AdminSearch } from "@updatenight/ui/components/admin/admin-search";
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
import {
	type AiProcessingMode,
	useAiProcessing,
} from "@updatenight/ui/hooks/admin/use-ai-processing";
import { useBulkRunner } from "@updatenight/ui/hooks/admin/use-bulk-runner";
import { useSearchedRows } from "@updatenight/ui/hooks/admin/use-searched-rows";
import {
	type AdminActionResult,
	countLabel,
	settleAll,
} from "@updatenight/ui/lib/admin/action-result";
import { sendChanges } from "@updatenight/ui/lib/admin/changed-fields";
import { rowAt, selectedRowIds } from "@updatenight/ui/lib/admin/grid-rows";
import {
	type NewsInput,
	type NewsRow,
	type NewsStatus,
	newsGridPatch,
	newsToFormValues,
} from "@updatenight/ui/lib/admin/news";
import { useState } from "react";

/** The app's reads and writes for news. */
export interface NewsApi {
	aiProcessing: AiProcessingMode;
	bulkDelete: (ids: string[]) => Promise<AdminActionResult>;
	bulkProcess: (ids: string[]) => Promise<AdminActionResult>;
	bulkPublish: (ids: string[]) => Promise<AdminActionResult>;
	create: (input: NewsInput) => Promise<AdminActionResult>;
	/** The newest stories, or those a search on title or source finds. */
	fetchAll: (search?: string) => Promise<NewsRow[]>;
	process: (id: string) => Promise<AdminActionResult>;
	publish: (id: string) => Promise<AdminActionResult>;
	remove: (id: string) => Promise<AdminActionResult>;
	unpublish: (id: string) => Promise<AdminActionResult>;
	update: (id: string, patch: Partial<NewsInput>) => Promise<AdminActionResult>;
}

const NEWS_QUERY_KEY = ["admin", "news"] as const;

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
	} = useAdminKit();
	const news = useSearchedRows<NewsRow>({
		initialData: initialItems,
		queryFn: api.fetchAll,
		queryKey: NEWS_QUERY_KEY,
	});
	const form = useAdminFormSubmit(news.invalidate);
	const processRows = useAiProcessing(news, api.aiProcessing);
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
			const tasks: (() => Promise<unknown>)[] = [];
			for (const row of newData) {
				const before = previous.find((r) => r._id === row._id);
				const patch = before ? newsGridPatch(before, row) : {};
				if (Object.keys(patch).length > 0) {
					tasks.push(() => api.update(row._id, patch));
				}
			}
			news.replace(newData);
			if (tasks.length > 0) {
				const failure = "The change was not saved";
				const result = await settleAll(tasks, failure);
				if (result.ok) {
					notify.success("Saved");
				} else {
					notify.error(result.error ?? failure);
				}
				news.invalidate();
			}
		},
		onRowsDelete: (rows) => askToRemove(rows.map((r) => r._id)),
	});
	const bulk = useBulkRunner({
		onError: news.invalidate,
		onSettled: () => grid.table.resetRowSelection(),
	});
	const selectedIds = selectedRowIds(grid.table);
	const askToRemove = (ids: string[]) =>
		bulk.run(() => removeRows(ids), {
			title: `Delete ${countLabel(ids.length, "news item")}?`,
			description:
				"The selected news items are deleted permanently. This cannot be undone.",
			actionLabel: "Delete",
			destructive: true,
		});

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
			variant: "secondary",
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
			onClick: () => askToRemove(selectedIds),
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
		<AdminPage fill>
			{bulk.confirmDialog}
			<AdminPageHeader
				actions={
					<Button
						onClick={() => {
							form.setError(null);
							setCreateOpen(true);
						}}
						size="sm"
					>
						+ New item
					</Button>
				}
				title="News"
			/>

			<AdminGridToolbar
				actions={actions}
				busy={bulk.busy}
				selectedCount={selectedIds.length}
				table={grid.table}
			>
				<AdminSearch
					label="Search news"
					loading={news.loading}
					onSearch={(search) => {
						grid.table.resetRowSelection();
						news.onSearch(search);
					}}
					placeholder="Search title or source…"
				/>
			</AdminGridToolbar>

			<DataGrid
				{...grid}
				contextMenuExtraItems={contextMenuExtraItems}
				fill
				label="News"
			/>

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
						await form.submit(
							() =>
								sendChanges(newsToFormValues(editItem), values, (patch) =>
									api.update(editItem._id, patch)
								),
							{
								close: () => setEditItem(null),
								success: "Updated",
							}
						);
					}
				}}
				saving={form.saving}
			/>
		</AdminPage>
	);
}
