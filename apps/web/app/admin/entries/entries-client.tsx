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
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
import { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import {
	ArchiveIcon,
	BotIcon,
	CheckCircleIcon,
	EditIcon,
	FlagIcon,
	TrashIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/src/components/confirm-dialog";
import { PageHeader } from "@/src/components/page-header";
import type { EntryInput, EntryRow } from "./actions";
import {
	bulkHardDeleteEntriesAction,
	createEntryAction,
	fetchAdminEntries,
	hardDeleteEntryAction,
	updateEntryAction,
} from "./actions";
import { ENTRY_COLUMNS } from "./entries-columns";
import {
	buildEntryPatch,
	EMPTY_FORM,
	ENTRIES_QUERY_KEY,
	entryToFormValues,
} from "./entries-helpers";
import { createEntryMutations } from "./entries-mutations";
import { EntryForm } from "./entry-form";
import { UpdateRequestsDialog } from "./update-requests-dialog";

// ---------------------------------------------------------------------------
// Main client component
// ---------------------------------------------------------------------------

interface EntriesClientProps {
	initialData: EntryRow[];
}

export function EntriesClient({ initialData }: EntriesClientProps) {
	const queryClient = useQueryClient();

	const { data = [] } = useQuery({
		queryKey: ENTRIES_QUERY_KEY,
		queryFn: () => fetchAdminEntries(),
		initialData,
	});

	const [createOpen, setCreateOpen] = useState(false);
	const [editEntry, setEditEntry] = useState<EntryRow | null>(null);
	const [requestsEntry, setRequestsEntry] = useState<EntryRow | null>(null);
	const { confirm, dialog: confirmDialog } = useConfirm();
	const [saving, setSaving] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	const [bulkBusy, setBulkBusy] = useState(false);

	function invalidate() {
		queryClient.invalidateQueries({ queryKey: ENTRIES_QUERY_KEY });
	}

	function patchCache(updater: (prev: EntryRow[]) => EntryRow[]) {
		queryClient.setQueryData<EntryRow[]>(ENTRIES_QUERY_KEY, (prev) =>
			updater(prev ?? [])
		);
	}

	const grid = useDataGrid<EntryRow>({
		data,
		columns: ENTRY_COLUMNS,
		rowHeight: "short",
		enableSearch: true,
		getRowId: (row) => row._id,
		onDataChange: async (newData) => {
			const orig =
				queryClient.getQueryData<EntryRow[]>(ENTRIES_QUERY_KEY) ?? [];
			const tasks: Promise<unknown>[] = [];
			for (const row of newData) {
				const origRow = orig.find((r) => r._id === row._id);
				if (!origRow) {
					continue;
				}
				const patch = buildEntryPatch(row, origRow);
				if (Object.keys(patch).length > 0) {
					tasks.push(updateEntryAction(row._id, patch));
				}
			}
			queryClient.setQueryData(ENTRIES_QUERY_KEY, newData);
			if (tasks.length > 0) {
				await Promise.all(tasks);
				invalidate();
				toast.success("Saved");
			}
		},
		onRowsDelete: async (rows) => {
			const ids = rows.map((r) => r._id);
			patchCache((prev) => prev.filter((r) => !ids.includes(r._id)));
			const result = await bulkHardDeleteEntriesAction(ids);
			if (!result.ok) {
				invalidate();
				toast.error(result.error ?? "Delete failed");
				return;
			}
			toast.success(
				`Deleted ${ids.length} entr${ids.length === 1 ? "y" : "ies"}`
			);
		},
	});

	const selectedRows = grid.table.getSelectedRowModel().rows;
	const selectedIds = selectedRows.map((r) => r.original._id);

	async function handleCreate(values: EntryInput) {
		setSaving(true);
		setFormError(null);
		try {
			const result = await createEntryAction(values);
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
			const result = await updateEntryAction(id, values);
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

	const {
		handlePublish,
		handleArchive,
		handleProcess,
		doBulkPublish,
		doBulkArchive,
		doBulkProcess,
		doBulkDelete,
	} = createEntryMutations(patchCache, invalidate);

	async function handleBulkAction(
		action: "publish" | "archive" | "process" | "delete"
	) {
		if (!selectedIds.length) {
			return;
		}
		if (
			action === "delete" &&
			!(await confirm({
				title: `Delete ${selectedIds.length} entr${selectedIds.length === 1 ? "y" : "ies"}?`,
				description:
					"The selected entries are deleted permanently. This cannot be undone.",
				actionLabel: "Delete",
				destructive: true,
			}))
		) {
			return;
		}
		setBulkBusy(true);
		try {
			if (action === "publish") {
				await doBulkPublish(selectedIds);
			} else if (action === "archive") {
				await doBulkArchive(selectedIds);
			} else if (action === "process") {
				await doBulkProcess(selectedIds);
			} else {
				await doBulkDelete(selectedIds);
			}
			grid.table.resetRowSelection();
		} catch (err) {
			invalidate();
			toast.error(
				err instanceof Error ? err.message : "An unexpected error occurred"
			);
		} finally {
			setBulkBusy(false);
		}
	}

	const contextMenuExtraItems = (rowIndex: number | null) => {
		if (rowIndex === null) {
			return null;
		}
		const row = grid.table.getRowModel().rows[rowIndex]?.original;
		if (!row) {
			return null;
		}
		return (
			<>
				<DropdownMenuItem
					onClick={() => {
						setFormError(null);
						setEditEntry(row);
					}}
				>
					<EditIcon className="mr-2 size-3.5" />
					Edit full form
				</DropdownMenuItem>
				<DropdownMenuItem onClick={() => setRequestsEntry(row)}>
					<FlagIcon className="mr-2 size-3.5" />
					Update requests
					{row.pendingRequests > 0 && (
						<span className="ml-auto rounded-full bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-500 text-xs">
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
					onClick={async () => {
						const confirmed = await confirm({
							title: `Delete "${row.name}"?`,
							description:
								"This entry is deleted permanently. This cannot be undone.",
							actionLabel: "Delete entry",
							destructive: true,
						});
						if (!confirmed) {
							return;
						}
						patchCache((prev) => prev.filter((r) => r._id !== row._id));
						const result = await hardDeleteEntryAction(row._id);
						if (!result.ok) {
							invalidate();
							toast.error(result.error ?? "Delete failed");
							return;
						}
						toast.success("Deleted");
					}}
					variant="destructive"
				>
					<TrashIcon className="mr-2 size-3.5" />
					Delete
				</DropdownMenuItem>
				<DropdownMenuSeparator />
			</>
		);
	};

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
			{confirmDialog}
			{/* Header */}
			<div className="flex items-center justify-between">
				<PageHeader title="Entries" />
				<Button
					onClick={() => {
						setFormError(null);
						setCreateOpen(true);
					}}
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
						<span className="text-muted-foreground text-sm">
							{selectedIds.length} selected
						</span>
						<Button
							disabled={bulkBusy}
							onClick={() => handleBulkAction("process")}
							size="sm"
							variant="outline"
						>
							Process AI
						</Button>
						<Button
							disabled={bulkBusy}
							onClick={() => handleBulkAction("publish")}
							size="sm"
						>
							Publish
						</Button>
						<Button
							disabled={bulkBusy}
							onClick={() => handleBulkAction("archive")}
							size="sm"
							variant="outline"
						>
							Archive
						</Button>
						<Button
							disabled={bulkBusy}
							onClick={() => handleBulkAction("delete")}
							size="sm"
							variant="destructive"
						>
							Delete
						</Button>
					</div>
				)}
			</div>

			{/* Grid */}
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
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>New entry</DialogTitle>
					</DialogHeader>
					<EntryForm
						error={formError}
						initial={EMPTY_FORM}
						key={String(createOpen)}
						libraries={data.filter(
							(entry) => entry.kind === "component-library"
						)}
						onCancel={() => {
							setCreateOpen(false);
							setFormError(null);
						}}
						onSubmit={handleCreate}
						saving={saving}
						submitLabel="Create entry"
					/>
				</DialogContent>
			</Dialog>

			{/* Edit dialog */}
			<Dialog
				onOpenChange={(open) => {
					if (!open) {
						setEditEntry(null);
						setFormError(null);
					}
				}}
				open={editEntry !== null}
			>
				{editEntry && (
					<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
						<DialogHeader>
							<DialogTitle>Edit entry: {editEntry.name}</DialogTitle>
						</DialogHeader>
						<EntryForm
							error={formError}
							initial={entryToFormValues(editEntry)}
							key={editEntry._id}
							libraries={data.filter(
								(entry) => entry.kind === "component-library"
							)}
							onCancel={() => {
								setEditEntry(null);
								setFormError(null);
							}}
							onSubmit={(values) => handleUpdate(editEntry._id, values)}
							saving={saving}
							submitLabel="Save changes"
						/>
					</DialogContent>
				)}
			</Dialog>

			{/* Update requests dialog */}
			{requestsEntry && (
				<UpdateRequestsDialog
					entryId={requestsEntry._id}
					entryName={requestsEntry.name}
					onClose={() => setRequestsEntry(null)}
					onResolved={() => {
						patchCache((prev) =>
							prev.map((r) =>
								r._id === requestsEntry._id
									? {
											...r,
											pendingRequests: Math.max(0, r.pendingRequests - 1),
										}
									: r
							)
						);
					}}
					open={requestsEntry !== null}
				/>
			)}
		</div>
	);
}
