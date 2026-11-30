"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@updatenight/ui/components/button";
import { DataGrid } from "@updatenight/ui/components/data-grid/data-grid";
import { DataGridSortMenu } from "@updatenight/ui/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@updatenight/ui/components/data-grid/data-grid-view-menu";
import { DataGridFilterMenu } from "@updatenight/ui/components/data-grid/filter/data-grid-filter-menu";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/src/components/confirm-dialog";
import { PageHeader } from "@/src/components/page-header";
import type { NewsInput, NewsRow } from "./actions";
import {
	bulkDeleteNewsAction,
	bulkProcessNewsAction,
	bulkPublishNewsAction,
	createNewsAction,
	fetchAdminNews,
	processNewsAction,
	updateNewsAction,
} from "./actions";
import { NEWS_COLUMNS } from "./news-columns";
import { NewsForm } from "./news-form";
import {
	EMPTY_NEWS_FORM,
	NEWS_QUERY_KEY,
	newsToFormValues,
} from "./news-helpers";
import { NewsRowMenuItems } from "./news-row-menu";

// ---------------------------------------------------------------------------
// Main client component
// ---------------------------------------------------------------------------

interface NewsClientProps {
	initialData: NewsRow[];
}

export function NewsClient({ initialData }: NewsClientProps) {
	const queryClient = useQueryClient();

	const { data = [] } = useQuery({
		queryKey: NEWS_QUERY_KEY,
		queryFn: () => fetchAdminNews(),
		initialData,
	});

	const [createOpen, setCreateOpen] = useState(false);
	const [editItem, setEditItem] = useState<NewsRow | null>(null);
	const [saving, setSaving] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	const [bulkBusy, setBulkBusy] = useState(false);
	const [processingId, setProcessingId] = useState<string | null>(null);
	const { confirm, dialog: confirmDialog } = useConfirm();

	function invalidate() {
		queryClient.invalidateQueries({ queryKey: NEWS_QUERY_KEY });
	}

	function patchCache(updater: (prev: NewsRow[]) => NewsRow[]) {
		queryClient.setQueryData<NewsRow[]>(NEWS_QUERY_KEY, (prev) =>
			updater(prev ?? [])
		);
	}

	const grid = useDataGrid<NewsRow>({
		data,
		columns: NEWS_COLUMNS,
		rowHeight: "short",
		enableSearch: true,
		getRowId: (row) => row._id,
		onDataChange: async (newData) => {
			const orig = queryClient.getQueryData<NewsRow[]>(NEWS_QUERY_KEY) ?? [];
			const tasks: Promise<unknown>[] = [];
			for (const row of newData) {
				const origRow = orig.find((r) => r._id === row._id);
				if (!origRow) {
					continue;
				}
				const patch: Partial<NewsInput> = {};
				if (row.title !== origRow.title) {
					patch.title = row.title;
				}
				if (row.status !== origRow.status) {
					patch.status = row.status as NewsInput["status"];
				}
				if (row.sourceName !== origRow.sourceName) {
					patch.sourceName = row.sourceName;
				}
				if (Object.keys(patch).length > 0) {
					tasks.push(updateNewsAction(row._id, patch));
				}
			}
			queryClient.setQueryData(NEWS_QUERY_KEY, newData);
			if (tasks.length > 0) {
				await Promise.all(tasks);
				toast.success("Saved");
				invalidate();
			}
		},
		onRowsDelete: async (rows) => {
			const ids = rows.map((r) => r._id);
			patchCache((prev) => prev.filter((r) => !ids.includes(r._id)));
			const result = await bulkDeleteNewsAction(ids);
			if (!result.ok) {
				invalidate();
				toast.error(result.error ?? "Failed");
				return;
			}
			toast.success(`Deleted ${ids.length}`);
		},
	});

	const selectedRows = grid.table.getSelectedRowModel().rows;
	const selectedIds = selectedRows.map((r) => r.original._id);

	async function handleCreate(values: NewsInput) {
		setSaving(true);
		setFormError(null);
		try {
			const result = await createNewsAction(values);
			if (!result.ok) {
				setFormError(result.error ?? "Failed");
				return;
			}
			setCreateOpen(false);
			toast.success("Created");
			invalidate();
		} finally {
			setSaving(false);
		}
	}

	async function handleUpdate(id: string, values: NewsInput) {
		setSaving(true);
		setFormError(null);
		try {
			const result = await updateNewsAction(id, values);
			if (!result.ok) {
				setFormError(result.error ?? "Failed");
				return;
			}
			setEditItem(null);
			toast.success("Updated");
			invalidate();
		} finally {
			setSaving(false);
		}
	}

	async function handleProcess(id: string) {
		setProcessingId(id);
		patchCache((prev) =>
			prev.map((r) =>
				r._id === id ? { ...r, aiProcessed: "processing" as const } : r
			)
		);
		try {
			const result = await processNewsAction(id);
			if (!result.ok) {
				invalidate();
				toast.error(result.error ?? "Process failed");
				return;
			}
			toast.success("Processing…");
			setTimeout(() => invalidate(), 55_000);
		} catch (err) {
			invalidate();
			toast.error(
				err instanceof Error ? err.message : "An unexpected error occurred"
			);
		} finally {
			setProcessingId(null);
		}
	}

	async function handleBulkProcess() {
		if (!selectedIds.length) {
			return;
		}
		setBulkBusy(true);
		patchCache((prev) =>
			prev.map((r) =>
				selectedIds.includes(r._id)
					? { ...r, aiProcessed: "processing" as const }
					: r
			)
		);
		try {
			const result = await bulkProcessNewsAction(selectedIds);
			if (!result.ok) {
				invalidate();
				toast.error(result.error ?? "Failed");
				return;
			}
			grid.table.resetRowSelection();
			toast.success(`Processing ${selectedIds.length}…`);
			setTimeout(() => invalidate(), 55_000);
		} catch (err) {
			invalidate();
			toast.error(
				err instanceof Error ? err.message : "An unexpected error occurred"
			);
		} finally {
			setBulkBusy(false);
		}
	}

	async function handleBulkPublish() {
		if (!selectedIds.length) {
			return;
		}
		setBulkBusy(true);
		try {
			patchCache((prev) =>
				prev.map((r) =>
					selectedIds.includes(r._id) ? { ...r, status: "published" } : r
				)
			);
			const result = await bulkPublishNewsAction(selectedIds);
			if (!result.ok) {
				invalidate();
				toast.error(result.error ?? "Failed");
				return;
			}
			grid.table.resetRowSelection();
			toast.success(`Published ${selectedIds.length}`);
		} catch (err) {
			invalidate();
			toast.error(
				err instanceof Error ? err.message : "An unexpected error occurred"
			);
		} finally {
			setBulkBusy(false);
		}
	}

	async function handleBulkDelete() {
		if (!selectedIds.length) {
			return;
		}
		const confirmed = await confirm({
			title: `Delete ${selectedIds.length} news item${selectedIds.length === 1 ? "" : "s"}?`,
			description:
				"The selected news items are deleted permanently. This cannot be undone.",
			actionLabel: "Delete",
			destructive: true,
		});
		if (!confirmed) {
			return;
		}
		setBulkBusy(true);
		try {
			patchCache((prev) => prev.filter((r) => !selectedIds.includes(r._id)));
			const result = await bulkDeleteNewsAction(selectedIds);
			if (!result.ok) {
				invalidate();
				toast.error(result.error ?? "Failed");
				return;
			}
			grid.table.resetRowSelection();
			toast.success(`Deleted ${selectedIds.length}`);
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
				<NewsRowMenuItems
					confirm={confirm}
					handleProcess={handleProcess}
					invalidate={invalidate}
					patchCache={patchCache}
					processingId={processingId}
					row={row}
					setEditItem={setEditItem}
					setFormError={setFormError}
				/>
			);
		},
		// biome-ignore lint/correctness/useExhaustiveDependencies: handlers are stable refs defined in component scope
		[grid.table, processingId, handleProcess, patchCache, invalidate, confirm]
	);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
			{confirmDialog}
			<div className="flex items-center justify-between">
				<PageHeader title="News" />
				<Button
					onClick={() => {
						setFormError(null);
						setCreateOpen(true);
					}}
					size="sm"
				>
					+ New item
				</Button>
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
							onClick={handleBulkProcess}
							size="sm"
							variant="outline"
						>
							Process AI
						</Button>
						<Button disabled={bulkBusy} onClick={handleBulkPublish} size="sm">
							Publish
						</Button>
						<Button
							disabled={bulkBusy}
							onClick={handleBulkDelete}
							size="sm"
							variant="destructive"
						>
							Delete
						</Button>
					</div>
				)}
			</div>

			<DataGrid {...grid} contextMenuExtraItems={contextMenuExtraItems} fill />

			{/* Create dialog */}
			<Dialog
				onOpenChange={(open) => {
					if (!open) {
						setCreateOpen(false);
						setFormError(null);
					}
				}}
				open={createOpen}
			>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
					<DialogHeader>
						<DialogTitle>New news item</DialogTitle>
					</DialogHeader>
					<NewsForm
						error={formError}
						initial={EMPTY_NEWS_FORM}
						key={String(createOpen)}
						onCancel={() => {
							setCreateOpen(false);
							setFormError(null);
						}}
						onSubmit={handleCreate}
						saving={saving}
						submitLabel="Create"
					/>
				</DialogContent>
			</Dialog>

			{/* Edit dialog */}
			<Dialog
				onOpenChange={(open) => {
					if (!open) {
						setEditItem(null);
						setFormError(null);
					}
				}}
				open={editItem !== null}
			>
				{editItem && (
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
						<DialogHeader>
							<DialogTitle>Edit news item: {editItem.title}</DialogTitle>
						</DialogHeader>
						<NewsForm
							error={formError}
							initial={newsToFormValues(editItem)}
							key={editItem._id}
							onCancel={() => {
								setEditItem(null);
								setFormError(null);
							}}
							onSubmit={(values) => handleUpdate(editItem._id, values)}
							saving={saving}
							submitLabel="Save changes"
						/>
					</DialogContent>
				)}
			</Dialog>
		</div>
	);
}
