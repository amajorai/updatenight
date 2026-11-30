import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircleIcon, ArchiveIcon, EditIcon, TrashIcon, BotIcon } from "lucide-react";
import * as React from "react";
import { DataGrid } from "@updatenight/ui/components/data-grid/data-grid";
import { DataGridFilterMenu } from "@updatenight/ui/components/data-grid/filter/data-grid-filter-menu";
import { DataGridSortMenu } from "@updatenight/ui/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@updatenight/ui/components/data-grid/data-grid-view-menu";
import { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import { Button } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
import { sileo } from "sileo";
import {
	bulkDeleteNews,
	bulkProcessNewsFn,
	bulkPublishNews,
	createNews,
	deleteNews,
	fetchAdminNews,
	processNewsFn,
	publishNews,
	unpublishNews,
	updateNews,
} from "@/routes/admin.news";
import { NEWS_COLUMNS } from "./news-columns";
import { NewsForm } from "./news-form";
import {
	EMPTY_NEWS_FORM,
	NEWS_QUERY_KEY,
	type NewsInput,
	type NewsRow,
	newsToFormValues,
} from "./news-shared";

export function AdminNews() {
	const queryClient = useQueryClient();
	const { data = [] } = useQuery({
		queryKey: NEWS_QUERY_KEY,
		queryFn: () => fetchAdminNews({ data: {} }),
	});

	function invalidate() {
		queryClient.invalidateQueries({ queryKey: NEWS_QUERY_KEY });
	}

	function patchCache(updater: (prev: NewsRow[]) => NewsRow[]) {
		queryClient.setQueryData<NewsRow[]>(NEWS_QUERY_KEY, (prev) => updater(prev ?? []));
	}

	const [createOpen, setCreateOpen] = React.useState(false);
	const [editItem, setEditItem] = React.useState<NewsRow | null>(null);
	const [saving, setSaving] = React.useState(false);
	const [formError, setFormError] = React.useState<string | null>(null);
	const [bulkBusy, setBulkBusy] = React.useState(false);
	const [processingId, setProcessingId] = React.useState<string | null>(null);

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
				if (!origRow) continue;
				const patch: Record<string, unknown> = {};
				if (row.title !== origRow.title) patch.title = row.title;
				if (row.status !== origRow.status) patch.status = row.status;
				if (row.sourceName !== origRow.sourceName) patch.sourceName = row.sourceName;
				if (Object.keys(patch).length > 0) {
					tasks.push(updateNews({ data: { id: row._id, ...patch } as { id: string } & Partial<NewsInput> }));
				}
			}
			queryClient.setQueryData(NEWS_QUERY_KEY, newData);
			if (tasks.length > 0) {
				await Promise.all(tasks);
				sileo.success({ title: "Saved" });
				invalidate();
			}
		},
		onRowsDelete: async (rows) => {
			const ids = rows.map((r) => r._id);
			patchCache((prev) => prev.filter((r) => !ids.includes(r._id)));
			const result = await bulkDeleteNews({ data: { ids } });
			if (!result.ok) { invalidate(); sileo.error({ title: result.error ?? "Failed" }); return; }
			sileo.success({ title: `Deleted ${ids.length}` });
		},
	});

	const selectedRows = grid.table.getSelectedRowModel().rows;
	const selectedIds = selectedRows.map((r) => r.original._id);

	async function handleCreate(values: NewsInput) {
		setSaving(true);
		setFormError(null);
		try {
			const result = await createNews({ data: values });
			if (!result.ok) { setFormError(result.error ?? "Failed"); return; }
			setCreateOpen(false);
			sileo.success({ title: "Created" });
			invalidate();
		} finally {
			setSaving(false);
		}
	}

	async function handleUpdate(id: string, values: NewsInput) {
		setSaving(true);
		setFormError(null);
		try {
			const result = await updateNews({ data: { id, ...values } });
			if (!result.ok) { setFormError(result.error ?? "Failed"); return; }
			setEditItem(null);
			sileo.success({ title: "Updated" });
			invalidate();
		} finally {
			setSaving(false);
		}
	}

	async function handleProcess(id: string) {
		setProcessingId(id);
		try {
			const result = await processNewsFn({ data: { id } });
			if (!result.ok) { sileo.error({ title: result.error ?? "Process failed" }); return; }
			patchCache((prev) => prev.map((r) => r._id === id ? { ...r, aiProcessed: true } : r));
			sileo.success({ title: "AI processed" });
		} finally {
			setProcessingId(null);
		}
	}

	async function handleBulkProcess() {
		if (!selectedIds.length) return;
		setBulkBusy(true);
		try {
			const result = await bulkProcessNewsFn({ data: { ids: selectedIds } });
			if (!result.ok) { sileo.error({ title: result.error ?? "Failed" }); return; }
			patchCache((prev) => prev.map((r) => selectedIds.includes(r._id) ? { ...r, aiProcessed: true } : r));
			grid.table.resetRowSelection();
			sileo.success({ title: `Processed ${selectedIds.length}` });
		} catch (err) {
			invalidate();
			sileo.error({ title: err instanceof Error ? err.message : "An unexpected error occurred" });
		} finally {
			setBulkBusy(false);
		}
	}

	async function handleBulkPublish() {
		if (!selectedIds.length) return;
		setBulkBusy(true);
		try {
			patchCache((prev) => prev.map((r) => selectedIds.includes(r._id) ? { ...r, status: "published" } : r));
			const result = await bulkPublishNews({ data: { ids: selectedIds } });
			if (!result.ok) { invalidate(); sileo.error({ title: result.error ?? "Failed" }); return; }
			grid.table.resetRowSelection();
			sileo.success({ title: `Published ${selectedIds.length}` });
		} catch (err) {
			invalidate();
			sileo.error({ title: err instanceof Error ? err.message : "An unexpected error occurred" });
		} finally {
			setBulkBusy(false);
		}
	}

	async function handleBulkDelete() {
		if (!selectedIds.length) return;
		if (!window.confirm(`Delete ${selectedIds.length} news item${selectedIds.length === 1 ? "" : "s"}?`)) return;
		setBulkBusy(true);
		try {
			patchCache((prev) => prev.filter((r) => !selectedIds.includes(r._id)));
			const result = await bulkDeleteNews({ data: { ids: selectedIds } });
			if (!result.ok) { invalidate(); sileo.error({ title: result.error ?? "Failed" }); return; }
			grid.table.resetRowSelection();
			sileo.success({ title: `Deleted ${selectedIds.length}` });
		} catch (err) {
			invalidate();
			sileo.error({ title: err instanceof Error ? err.message : "An unexpected error occurred" });
		} finally {
			setBulkBusy(false);
		}
	}

	const contextMenuExtraItems = React.useCallback(
		(rowIndex: number | null) => {
			if (rowIndex === null) return null;
			const row = grid.table.getRowModel().rows[rowIndex]?.original;
			if (!row) return null;
			return (
				<>
					<DropdownMenuItem onClick={() => { setFormError(null); setEditItem(row); }}>
						<EditIcon className="mr-2 size-3.5" />
						Edit
					</DropdownMenuItem>
					<DropdownMenuItem disabled={processingId === row._id} onClick={() => handleProcess(row._id)}>
						<BotIcon className="mr-2 size-3.5" />
						{processingId === row._id ? "Processing…" : "Process AI"}
					</DropdownMenuItem>
					{row.status === "draft" ? (
						<DropdownMenuItem
							onClick={async () => {
								patchCache((prev) => prev.map((r) => r._id === row._id ? { ...r, status: "published" } : r));
								const result = await publishNews({ data: { id: row._id } });
								if (!result.ok) { invalidate(); sileo.error({ title: result.error ?? "Failed" }); return; }
								sileo.success({ title: "Published" });
							}}
						>
							<CheckCircleIcon className="mr-2 size-3.5" />
							Publish
						</DropdownMenuItem>
					) : (
						<DropdownMenuItem
							onClick={async () => {
								patchCache((prev) => prev.map((r) => r._id === row._id ? { ...r, status: "draft" } : r));
								const result = await unpublishNews({ data: { id: row._id } });
								if (!result.ok) { invalidate(); sileo.error({ title: result.error ?? "Failed" }); return; }
								sileo.success({ title: "Unpublished" });
							}}
						>
							<ArchiveIcon className="mr-2 size-3.5" />
							Unpublish
						</DropdownMenuItem>
					)}
					<DropdownMenuSeparator />
					<DropdownMenuItem
						variant="destructive"
						onClick={async () => {
							if (!window.confirm(`Delete "${row.title}"?`)) return;
							patchCache((prev) => prev.filter((r) => r._id !== row._id));
							const result = await deleteNews({ data: { id: row._id } });
							if (!result.ok) { invalidate(); sileo.error({ title: result.error ?? "Failed" }); return; }
							sileo.success({ title: "Deleted" });
						}}
					>
						<TrashIcon className="mr-2 size-3.5" />
						Delete
					</DropdownMenuItem>
					<DropdownMenuSeparator />
				</>
			);
		},
		[grid.table],
	);

	return (
		<div className="flex flex-col gap-4 p-4">
			<div className="flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">News</h1>
				<Button onClick={() => { setFormError(null); setCreateOpen(true); }} size="sm">
					+ New item
				</Button>
			</div>

			<div className="flex items-center gap-2">
				<DataGridFilterMenu table={grid.table} />
				<DataGridSortMenu table={grid.table} />
				<DataGridViewMenu table={grid.table} />
				{selectedIds.length > 0 && (
					<div className="ml-auto flex items-center gap-2" data-grid-action-bar>
						<span className="text-muted-foreground text-sm">{selectedIds.length} selected</span>
						<Button disabled={bulkBusy} onClick={handleBulkProcess} size="sm" variant="outline">
							Process AI
						</Button>
						<Button disabled={bulkBusy} onClick={handleBulkPublish} size="sm">
							Publish
						</Button>
						<Button disabled={bulkBusy} onClick={handleBulkDelete} size="sm" variant="destructive">
							Delete
						</Button>
					</div>
				)}
			</div>

			<DataGrid
				{...grid}
				height={600}
				contextMenuExtraItems={contextMenuExtraItems}
			/>

			{/* Create dialog */}
			<Dialog onOpenChange={(open) => { setCreateOpen(open); if (!open) setFormError(null); }} open={createOpen}>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
					<DialogHeader><DialogTitle>New news item</DialogTitle></DialogHeader>
					<NewsForm
						error={formError}
						initial={EMPTY_NEWS_FORM}
						key={String(createOpen)}
						onCancel={() => { setCreateOpen(false); setFormError(null); }}
						onSubmit={handleCreate}
						saving={saving}
						submitLabel="Create"
					/>
				</DialogContent>
			</Dialog>

			{/* Edit dialog */}
			<Dialog onOpenChange={(open) => { if (!open) { setEditItem(null); setFormError(null); } }} open={editItem !== null}>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
					<DialogHeader><DialogTitle>Edit: {editItem?.title}</DialogTitle></DialogHeader>
					{editItem && (
						<NewsForm
							error={formError}
							initial={newsToFormValues(editItem)}
							key={editItem._id}
							onCancel={() => { setEditItem(null); setFormError(null); }}
							onSubmit={(values) => handleUpdate(editItem._id, values)}
							saving={saving}
							submitLabel="Save changes"
						/>
					)}
				</DialogContent>
			</Dialog>
		</div>
	);
}
