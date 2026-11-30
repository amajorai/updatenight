import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArchiveIcon, BotIcon, CheckCircleIcon, EditIcon, FlagIcon, TrashIcon } from "lucide-react";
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
	archiveEntry,
	bulkArchiveEntries,
	bulkHardDeleteEntries,
	bulkProcessEntriesFn,
	bulkPublishEntries,
	createEntry,
	fetchAdminEntries,
	hardDeleteEntry,
	processEntryFn,
	publishEntry,
	updateEntry,
} from "@/routes/admin.entries";
import { ENTRY_COLUMNS } from "./entries-columns";
import {
	EMPTY_FORM,
	ENTRIES_QUERY_KEY,
	type EntryInput,
	type EntryRow,
	entryToFormValues,
} from "./entries-shared";
import { EntryForm } from "./entry-form";
import { UpdateRequestsDialog } from "./update-requests-dialog";

export function AdminEntries() {
	const queryClient = useQueryClient();
	const { data = [] } = useQuery({
		queryKey: ENTRIES_QUERY_KEY,
		queryFn: () => fetchAdminEntries({ data: {} }),
	});

	const [createOpen, setCreateOpen] = React.useState(false);
	const [editEntry, setEditEntry] = React.useState<EntryRow | null>(null);
	const [requestsEntry, setRequestsEntry] = React.useState<EntryRow | null>(null);
	const [saving, setSaving] = React.useState(false);
	const [formError, setFormError] = React.useState<string | null>(null);
	const [bulkBusy, setBulkBusy] = React.useState(false);

	function invalidate() {
		queryClient.invalidateQueries({ queryKey: ENTRIES_QUERY_KEY });
	}

	function patchCache(updater: (prev: EntryRow[]) => EntryRow[]) {
		queryClient.setQueryData<EntryRow[]>(ENTRIES_QUERY_KEY, (prev) =>
			updater(prev ?? []),
		);
	}

	const grid = useDataGrid<EntryRow>({
		data,
		columns: ENTRY_COLUMNS,
		rowHeight: "short",
		enableSearch: true,
		getRowId: (row) => row._id,
		onDataChange: async (newData) => {
			const orig = queryClient.getQueryData<EntryRow[]>(ENTRIES_QUERY_KEY) ?? [];
			const tasks: Promise<unknown>[] = [];
			for (const row of newData) {
				const origRow = orig.find((r) => r._id === row._id);
				if (!origRow) continue;
				const patch: Record<string, unknown> = {};
				if (row.name !== origRow.name) patch.name = row.name;
				if (row.tagline !== origRow.tagline) patch.tagline = row.tagline;
				if (row.status !== origRow.status) patch.status = row.status;
				if (row.kind !== origRow.kind) patch.kind = row.kind;
				if (row.pricing !== origRow.pricing) patch.pricing = row.pricing;
				if (row.featured !== origRow.featured) patch.featured = row.featured;
				if (Object.keys(patch).length > 0) {
					tasks.push(updateEntry({ data: { id: row._id, ...patch } as { id: string } & Partial<EntryInput> }));
				}
			}
			// Optimistic: update cache immediately so grid stays in sync
			queryClient.setQueryData(ENTRIES_QUERY_KEY, newData);
			if (tasks.length > 0) {
				await Promise.all(tasks);
				invalidate();
				sileo.success({ title: "Saved" });
			}
		},
		onRowsDelete: async (rows) => {
			const ids = rows.map((r) => r._id);
			patchCache((prev) => prev.filter((r) => !ids.includes(r._id)));
			const result = await bulkHardDeleteEntries({ data: { ids } });
			if (!result.ok) { invalidate(); sileo.error({ title: result.error ?? "Delete failed" }); return; }
			sileo.success({ title: `Deleted ${ids.length} entr${ids.length === 1 ? "y" : "ies"}` });
		},
	});

	const selectedRows = grid.table.getSelectedRowModel().rows;
	const selectedIds = selectedRows.map((r) => r.original._id);

	async function handleCreate(values: EntryInput) {
		setSaving(true);
		setFormError(null);
		try {
			const result = await createEntry({ data: values });
			if (!result.ok) {
				setFormError(result.error ?? "Failed to create entry");
				return;
			}
			setCreateOpen(false);
			invalidate();
		} finally {
			setSaving(false);
		}
	}

	async function handleUpdate(id: string, values: EntryInput) {
		setSaving(true);
		setFormError(null);
		try {
			const result = await updateEntry({ data: { id, ...values } });
			if (!result.ok) {
				setFormError(result.error ?? "Failed to update entry");
				return;
			}
			setEditEntry(null);
			invalidate();
		} finally {
			setSaving(false);
		}
	}

	async function handlePublish(id: string) {
		patchCache((prev) => prev.map((r) => r._id === id ? { ...r, status: "published" } : r));
		try {
			const result = await publishEntry({ data: { id } });
			if (!result.ok) { invalidate(); sileo.error({ title: result.error ?? "Publish failed" }); return; }
			sileo.success({ title: "Published" });
		} catch (err) {
			invalidate();
			sileo.error({ title: err instanceof Error ? err.message : "An unexpected error occurred" });
		}
	}

	async function handleArchive(id: string) {
		patchCache((prev) => prev.map((r) => r._id === id ? { ...r, status: "archived" } : r));
		try {
			const result = await archiveEntry({ data: { id } });
			if (!result.ok) { invalidate(); sileo.error({ title: result.error ?? "Archive failed" }); return; }
			sileo.success({ title: "Archived" });
		} catch (err) {
			invalidate();
			sileo.error({ title: err instanceof Error ? err.message : "An unexpected error occurred" });
		}
	}

	async function handleProcess(id: string) {
		try {
			const result = await processEntryFn({ data: { id } });
			if (!result.ok) { sileo.error({ title: result.error ?? "Process failed" }); return; }
			patchCache((prev) => prev.map((r) => r._id === id ? { ...r, aiProcessed: true } : r));
			sileo.success({ title: "Processed" });
		} catch (err) {
			sileo.error({ title: err instanceof Error ? err.message : "An unexpected error occurred" });
		}
	}

	async function handleBulkAction(action: "publish" | "archive" | "process" | "delete") {
		if (!selectedIds.length) return;
		if (action === "delete") {
			if (!window.confirm(`Permanently delete ${selectedIds.length} entr${selectedIds.length === 1 ? "y" : "ies"}?`)) return;
		}
		setBulkBusy(true);
		try {
			if (action === "publish") {
				patchCache((prev) => prev.map((r) => selectedIds.includes(r._id) ? { ...r, status: "published" } : r));
				const r = await bulkPublishEntries({ data: { ids: selectedIds } });
				if (!r.ok) { invalidate(); sileo.error({ title: r.error ?? "Failed" }); return; }
				sileo.success({ title: `Published ${selectedIds.length}` });
			} else if (action === "archive") {
				patchCache((prev) => prev.map((r) => selectedIds.includes(r._id) ? { ...r, status: "archived" } : r));
				const r = await bulkArchiveEntries({ data: { ids: selectedIds } });
				if (!r.ok) { invalidate(); sileo.error({ title: r.error ?? "Failed" }); return; }
				sileo.success({ title: `Archived ${selectedIds.length}` });
			} else if (action === "process") {
				const r = await bulkProcessEntriesFn({ data: { ids: selectedIds } });
				if (!r.ok) { sileo.error({ title: r.error ?? "Failed" }); return; }
				patchCache((prev) => prev.map((r) => selectedIds.includes(r._id) ? { ...r, aiProcessed: true } : r));
				sileo.success({ title: `Processed ${selectedIds.length}` });
			} else {
				patchCache((prev) => prev.filter((r) => !selectedIds.includes(r._id)));
				const r = await bulkHardDeleteEntries({ data: { ids: selectedIds } });
				if (!r.ok) { invalidate(); sileo.error({ title: r.error ?? "Failed" }); return; }
				sileo.success({ title: `Deleted ${selectedIds.length}` });
			}
			grid.table.resetRowSelection();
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
					<DropdownMenuItem onClick={() => { setFormError(null); setEditEntry(row); }}>
						<EditIcon className="mr-2 size-3.5" />
						Edit full form
					</DropdownMenuItem>
					<DropdownMenuItem onClick={() => setRequestsEntry(row)}>
						<FlagIcon className="mr-2 size-3.5" />
						Update requests
						{row.pendingRequests > 0 && (
							<span className="ml-auto rounded-full bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-500">
								{row.pendingRequests}
							</span>
						)}
					</DropdownMenuItem>
					<DropdownMenuItem
						disabled={row.status === "published"}
						onClick={() => handlePublish(row._id)}
					>
						<CheckCircleIcon className="mr-2 size-3.5" />
						Publish
					</DropdownMenuItem>
					<DropdownMenuItem
						disabled={row.status === "archived"}
						onClick={() => handleArchive(row._id)}
					>
						<ArchiveIcon className="mr-2 size-3.5" />
						Archive
					</DropdownMenuItem>
					<DropdownMenuItem onClick={() => handleProcess(row._id)}>
						<BotIcon className="mr-2 size-3.5" />
						Process AI
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem
						variant="destructive"
						onClick={async () => {
							if (!window.confirm(`Permanently delete "${row.name}"?`)) return;
							patchCache((prev) => prev.filter((r) => r._id !== row._id));
							const result = await hardDeleteEntry({ data: { id: row._id } });
							if (!result.ok) { invalidate(); sileo.error({ title: result.error ?? "Delete failed" }); return; }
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
			{/* Header */}
			<div className="flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Entries</h1>
				<Button
					onClick={() => { setFormError(null); setCreateOpen(true); }}
					size="sm"
					type="button"
				>
					+ New entry
				</Button>
			</div>

			{/* Toolbar */}
			<div className="flex items-center gap-2">
				<DataGridFilterMenu table={grid.table} />
				<DataGridSortMenu table={grid.table} />
				<DataGridViewMenu table={grid.table} />
				{selectedIds.length > 0 && (
					<div className="ml-auto flex items-center gap-2" data-grid-action-bar>
						<span className="text-muted-foreground text-sm">{selectedIds.length} selected</span>
						<Button disabled={bulkBusy} onClick={() => handleBulkAction("process")} size="sm" variant="outline">
							Process AI
						</Button>
						<Button disabled={bulkBusy} onClick={() => handleBulkAction("publish")} size="sm">
							Publish
						</Button>
						<Button disabled={bulkBusy} onClick={() => handleBulkAction("archive")} size="sm" variant="outline">
							Archive
						</Button>
						<Button disabled={bulkBusy} onClick={() => handleBulkAction("delete")} size="sm" variant="destructive">
							Delete
						</Button>
					</div>
				)}
			</div>

			{/* Grid */}
			<DataGrid
				{...grid}
				height={600}
				contextMenuExtraItems={contextMenuExtraItems}
			/>

			{/* Create dialog */}
			<Dialog
				onOpenChange={(open) => { setCreateOpen(open); if (!open) setFormError(null); }}
				open={createOpen}
			>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader><DialogTitle>New entry</DialogTitle></DialogHeader>
					<EntryForm
						error={formError}
						initial={EMPTY_FORM}
						key={String(createOpen)}
						onCancel={() => { setCreateOpen(false); setFormError(null); }}
						onSubmit={handleCreate}
						saving={saving}
						submitLabel="Create entry"
					/>
				</DialogContent>
			</Dialog>

			{/* Edit dialog */}
			<Dialog
				onOpenChange={(open) => { if (!open) { setEditEntry(null); setFormError(null); } }}
				open={editEntry !== null}
			>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader><DialogTitle>Edit: {editEntry?.name}</DialogTitle></DialogHeader>
					{editEntry && (
						<EntryForm
							error={formError}
							initial={entryToFormValues(editEntry)}
							key={editEntry._id}
							onCancel={() => { setEditEntry(null); setFormError(null); }}
							onSubmit={(values) => handleUpdate(editEntry._id, values)}
							saving={saving}
							submitLabel="Save changes"
						/>
					)}
				</DialogContent>
			</Dialog>

			{/* Update requests dialog */}
			{requestsEntry && (
				<UpdateRequestsDialog
					entryId={requestsEntry._id}
					entryName={requestsEntry.name}
					open={requestsEntry !== null}
					onClose={() => setRequestsEntry(null)}
					onResolved={() => {
						patchCache((prev) =>
							prev.map((r) =>
								r._id === requestsEntry._id
									? { ...r, pendingRequests: Math.max(0, r.pendingRequests - 1) }
									: r,
							),
						);
					}}
				/>
			)}
		</div>
	);
}
