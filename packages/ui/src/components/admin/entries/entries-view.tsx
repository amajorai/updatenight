"use client";

import type { CatalogEntryKind } from "@updatenight/types";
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
import { entryColumns } from "@updatenight/ui/components/admin/entries/entries-columns";
import {
	type EntryRowActions,
	EntryRowMenuItems,
} from "@updatenight/ui/components/admin/entries/entries-row-menu";
import {
	CreateEntryDialog,
	EditEntryDialog,
} from "@updatenight/ui/components/admin/entries/entry-dialogs";
import {
	type UpdateRequestsApi,
	UpdateRequestsDialog,
} from "@updatenight/ui/components/admin/entries/update-requests-dialog";
import { Button } from "@updatenight/ui/components/button";
import { useAdminFormSubmit } from "@updatenight/ui/hooks/admin/use-admin-form-submit";
import { useAdminGrid } from "@updatenight/ui/hooks/admin/use-admin-grid";
import { useAdminRows } from "@updatenight/ui/hooks/admin/use-admin-rows";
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
import {
	type EntryInput,
	type EntryRow,
	type EntryStatusChange,
	entryGridPatch,
	entryToFormValues,
} from "@updatenight/ui/lib/admin/entries";
import { rowAt, selectedRowIds } from "@updatenight/ui/lib/admin/grid-rows";
import { useMemo, useState } from "react";

/** The app's reads and writes for entries. */
export interface EntriesApi {
	aiProcessing: AiProcessingMode;
	archive: (id: string) => Promise<AdminActionResult>;
	bulkArchive: (ids: string[]) => Promise<AdminActionResult>;
	bulkDelete: (ids: string[]) => Promise<AdminActionResult>;
	bulkProcess: (ids: string[]) => Promise<AdminActionResult>;
	bulkPublish: (ids: string[]) => Promise<AdminActionResult>;
	create: (input: EntryInput) => Promise<AdminActionResult>;
	/** The newest entries, or those a search on name, slug or website finds. */
	fetchAll: (search?: string) => Promise<EntryRow[]>;
	/** The kinds the app can store, offered in the form and the Kind column. */
	kinds: readonly CatalogEntryKind[];
	process: (id: string) => Promise<AdminActionResult>;
	publish: (id: string) => Promise<AdminActionResult>;
	remove: (id: string) => Promise<AdminActionResult>;
	update: (
		id: string,
		patch: Partial<EntryInput>
	) => Promise<AdminActionResult>;
	updateRequests: UpdateRequestsApi;
}

const ENTRIES_QUERY_KEY = ["admin", "entries"] as const;

/** Labels and writes of the two status changes. */
function statusChanges(api: EntriesApi) {
	return {
		published: {
			action: "Publish",
			bulk: api.bulkPublish,
			done: "Published",
			failure: "Publish failed",
			one: api.publish,
		},
		archived: {
			action: "Archive",
			bulk: api.bulkArchive,
			done: "Archived",
			failure: "Archive failed",
			one: api.archive,
		},
	} satisfies Record<EntryStatusChange, unknown>;
}

export function EntriesView({
	api,
	initialItems,
}: {
	api: EntriesApi;
	initialItems?: EntryRow[];
}) {
	const {
		grid: { DataGrid },
		notify,
	} = useAdminKit();
	const entries = useSearchedRows<EntryRow>({
		initialData: initialItems,
		queryFn: api.fetchAll,
		queryKey: ENTRIES_QUERY_KEY,
	});
	// The form offers the libraries of the whole list during a search too.
	const { rows: newestRows } = useAdminRows<EntryRow>({
		initialData: initialItems,
		queryFn: () => api.fetchAll(),
		queryKey: ENTRIES_QUERY_KEY,
	});
	const form = useAdminFormSubmit(entries.invalidate);
	const processRows = useAiProcessing(entries, api.aiProcessing);
	const [createOpen, setCreateOpen] = useState(false);
	const [editEntry, setEditEntry] = useState<EntryRow | null>(null);
	const [requestsEntry, setRequestsEntry] = useState<EntryRow | null>(null);
	const columns = useMemo(() => entryColumns(api.kinds), [api.kinds]);
	const libraries = useMemo(
		() =>
			[
				...new Map(
					[...newestRows, ...entries.rows].map((entry) => [entry._id, entry])
				).values(),
			].filter((entry) => entry.kind === "component-library"),
		[entries.rows, newestRows]
	);

	const removeRows = (ids: string[]) =>
		entries.write({
			apply: (rows) => rows.filter((r) => !ids.includes(r._id)),
			failure: "Delete failed",
			request: () => api.bulkDelete(ids),
			success: `Deleted ${countLabel(ids.length, "entry", "entries")}`,
		});
	const changes = statusChanges(api);
	const withStatus =
		(ids: string[], status: EntryStatusChange) => (rows: EntryRow[]) =>
			rows.map((r) => (ids.includes(r._id) ? { ...r, status } : r));

	const grid = useAdminGrid<EntryRow>({
		columns,
		data: entries.rows,
		getRowId: (row) => row._id,
		onDataChange: async (newData) => {
			const previous = entries.current();
			const tasks: (() => Promise<unknown>)[] = [];
			for (const row of newData) {
				const before = previous.find((r) => r._id === row._id);
				const patch = before ? entryGridPatch(before, row) : {};
				if (Object.keys(patch).length > 0) {
					tasks.push(() => api.update(row._id, patch));
				}
			}
			entries.replace(newData);
			if (tasks.length > 0) {
				const failure = "The change was not saved";
				const result = await settleAll(tasks, failure);
				if (result.ok) {
					notify.success("Saved");
				} else {
					notify.error(result.error ?? failure);
				}
				entries.invalidate();
			}
		},
		onRowsDelete: (rows) => askToRemove(rows.map((r) => r._id)),
	});
	const bulk = useBulkRunner({
		onError: entries.invalidate,
		onSettled: () => grid.table.resetRowSelection(),
	});
	const selectedIds = selectedRowIds(grid.table);
	const askToRemove = (ids: string[]) =>
		bulk.run(() => removeRows(ids), {
			title: `Delete ${countLabel(ids.length, "entry", "entries")}?`,
			description:
				"The selected entries are deleted permanently. This cannot be undone.",
			actionLabel: "Delete",
			destructive: true,
		});

	const rowActions: EntryRowActions = {
		edit: (row) => {
			form.setError(null);
			setEditEntry(row);
		},
		openRequests: setRequestsEntry,
		process: (id) =>
			processRows([id], () => api.process(id), {
				done: "Processed",
				failure: "Process failed",
				started: "Processing…",
			}),
		remove: async (row) => {
			const confirmed = await bulk.confirm({
				title: `Delete "${row.name}"?`,
				description:
					"This entry is deleted permanently. This cannot be undone.",
				actionLabel: "Delete entry",
				destructive: true,
			});
			if (confirmed) {
				await entries.write({
					apply: (rows) => rows.filter((r) => r._id !== row._id),
					failure: "Delete failed",
					request: () => api.remove(row._id),
					success: "Deleted",
				});
			}
		},
		setStatus: (id, status) =>
			entries.write({
				apply: withStatus([id], status),
				failure: changes[status].failure,
				request: () => changes[status].one(id),
				success: changes[status].done,
			}),
	};

	const bulkStatus = (status: EntryStatusChange): AdminBulkAction => ({
		label: changes[status].action,
		variant: status === "archived" ? "secondary" : undefined,
		onClick: () =>
			bulk.run(() =>
				entries.write({
					apply: withStatus(selectedIds, status),
					failure: "Failed",
					request: () => changes[status].bulk(selectedIds),
					success: `${changes[status].done} ${selectedIds.length}`,
				})
			),
	});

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
		bulkStatus("published"),
		bulkStatus("archived"),
		{
			label: "Delete",
			variant: "destructive",
			onClick: () => askToRemove(selectedIds),
		},
	];

	function contextMenuExtraItems(rowIndex: number | null) {
		const row = rowAt(grid.table, rowIndex);
		return row ? <EntryRowMenuItems actions={rowActions} row={row} /> : null;
	}

	function closeCreate() {
		setCreateOpen(false);
		form.setError(null);
	}
	function closeEdit() {
		setEditEntry(null);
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
						type="button"
					>
						+ New entry
					</Button>
				}
				title="Entries"
			/>

			<AdminGridToolbar
				actions={actions}
				busy={bulk.busy}
				selectedCount={selectedIds.length}
				table={grid.table}
			>
				<AdminSearch
					label="Search entries"
					loading={entries.loading}
					onSearch={(search) => {
						grid.table.resetRowSelection();
						entries.onSearch(search);
					}}
					placeholder="Search name, slug or website…"
				/>
			</AdminGridToolbar>

			<DataGrid
				{...grid}
				contextMenuExtraItems={contextMenuExtraItems}
				fill
				label="Entries"
			/>

			<CreateEntryDialog
				error={form.error}
				kinds={api.kinds}
				libraries={libraries}
				onClose={closeCreate}
				onSubmit={(values) =>
					form.submit(() => api.create(values), {
						close: () => setCreateOpen(false),
						failure: "Failed to create entry",
					})
				}
				open={createOpen}
				saving={form.saving}
			/>
			<EditEntryDialog
				entry={editEntry}
				error={form.error}
				kinds={api.kinds}
				libraries={libraries}
				onClose={closeEdit}
				onSubmit={async (values) => {
					if (editEntry) {
						await form.submit(
							() =>
								sendChanges(entryToFormValues(editEntry), values, (patch) =>
									api.update(editEntry._id, patch)
								),
							{
								close: () => setEditEntry(null),
								failure: "Failed to update entry",
							}
						);
					}
				}}
				saving={form.saving}
			/>

			{requestsEntry && (
				<UpdateRequestsDialog
					api={api.updateRequests}
					entryId={requestsEntry._id}
					entryName={requestsEntry.name}
					onClose={() => setRequestsEntry(null)}
					onResolved={() =>
						entries.patch((rows) =>
							rows.map((r) =>
								r._id === requestsEntry._id
									? {
											...r,
											pendingRequests: Math.max(0, r.pendingRequests - 1),
										}
									: r
							)
						)
					}
					open={requestsEntry !== null}
				/>
			)}
		</AdminPage>
	);
}
