"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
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
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import {
	ArchiveIcon,
	BotIcon,
	CheckCircleIcon,
	EditIcon,
	Loader2Icon,
	TrashIcon,
} from "lucide-react";
import { type FormEvent, useCallback, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/src/components/confirm-dialog";
import { DataGrid } from "@/src/components/data-grid/data-grid";
import { DataGridFilterMenu } from "@/src/components/data-grid/data-grid-filter-menu";
import { getDataGridSelectColumn } from "@/src/components/data-grid/data-grid-select-column";
import { DataGridSortMenu } from "@/src/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@/src/components/data-grid/data-grid-view-menu";
import { PageHeader } from "@/src/components/page-header";
import { useDataGrid } from "@/src/hooks/use-data-grid";
import type { NewsInput, NewsRow } from "./actions";
import {
	bulkDeleteNewsAction,
	bulkProcessNewsAction,
	bulkPublishNewsAction,
	createNewsAction,
	deleteNewsAction,
	fetchAdminNews,
	processNewsAction,
	publishNewsAction,
	unpublishNewsAction,
	updateNewsAction,
} from "./actions";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const EMPTY_NEWS_FORM: NewsInput = {
	title: "",
	summary: "",
	sourceUrl: "",
	sourceName: "",
	postedAt: new Date().toISOString().slice(0, 10),
	topics: "",
	status: "draft",
};

function newsToFormValues(row: NewsRow): NewsInput {
	return {
		title: row.title,
		summary: row.summary,
		sourceUrl: row.sourceUrl,
		sourceName: row.sourceName,
		postedAt: row.postedAt.slice(0, 10),
		topics: row.topics.join(", "),
		status: row.status as NewsInput["status"],
	};
}

const NEWS_QUERY_KEY = ["admin", "news"] as const;

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

const NEWS_COLUMNS: ColumnDef<NewsRow>[] = [
	getDataGridSelectColumn<NewsRow>(),
	{
		accessorKey: "title",
		header: "Title",
		size: 300,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "status",
		header: "Status",
		size: 110,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "draft", label: "Draft" },
					{ value: "published", label: "Published" },
				],
			},
		},
	},
	{
		accessorKey: "sourceName",
		header: "Source",
		size: 140,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "topics",
		header: "Topics",
		size: 200,
		cell: ({ getValue }) => {
			const topics = getValue() as string[];
			return (
				<span className="px-2 text-muted-foreground text-xs">
					{topics.join(", ")}
				</span>
			);
		},
	},
	{
		accessorKey: "postedAt",
		header: "Posted",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{new Date(getValue() as string).toLocaleDateString()}
			</span>
		),
	},
	{
		accessorKey: "sourceKind",
		header: "Kind",
		size: 90,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string) ?? "manual"}
			</span>
		),
	},
	{
		accessorKey: "aiProcessed",
		header: () => "AI",
		size: 80,
		cell: ({ getValue }) => {
			const v = getValue() as boolean | "processing";
			if (v === "processing") {
				return (
					<Loader2Icon className="size-3 animate-spin text-muted-foreground" />
				);
			}
			return (
				<span
					className={`text-xs ${v ? "text-green-500" : "text-muted-foreground"}`}
				>
					{v ? "done" : "pending"}
				</span>
			);
		},
	},
	{
		accessorKey: "sentiment",
		header: "Sentiment",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		accessorKey: "category",
		header: "Category",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		accessorKey: "aiModel",
		header: "Model",
		size: 160,
		cell: ({ getValue }) => (
			<span className="px-2 font-mono text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		accessorKey: "aiProcessedAt",
		header: "Processed",
		size: 110,
		cell: ({ getValue }) => {
			const value = getValue() as string | null | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs">
					{value ? new Date(value).toLocaleDateString() : "–"}
				</span>
			);
		},
	},
];

// ---------------------------------------------------------------------------
// NewsForm
// ---------------------------------------------------------------------------

interface NewsFormProps {
	error: string | null;
	initial: NewsInput;
	onCancel: () => void;
	onSubmit: (values: NewsInput) => Promise<void>;
	saving: boolean;
	submitLabel: string;
}

function NewsForm({
	initial,
	submitLabel,
	onSubmit,
	onCancel,
	error,
	saving,
}: NewsFormProps) {
	const [form, setForm] = useState<NewsInput>(initial);

	function set<K extends keyof NewsInput>(key: K, value: NewsInput[K]) {
		setForm((prev) => ({ ...prev, [key]: value }));
	}

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		await onSubmit(form);
	}

	return (
		<form className="space-y-4" onSubmit={handleSubmit}>
			{error && (
				<div className="rounded bg-red-500/10 px-3 py-2 text-red-400 text-sm">
					{error}
				</div>
			)}
			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="n-title"
				>
					Title <span className="text-red-400">*</span>
				</label>
				<Input
					id="n-title"
					onChange={(e) => set("title", e.target.value)}
					required
					value={form.title}
				/>
			</div>
			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="n-summary"
				>
					Summary <span className="text-red-400">*</span>
				</label>
				<Textarea
					id="n-summary"
					onChange={(e) => set("summary", e.target.value)}
					required
					rows={3}
					value={form.summary}
				/>
			</div>
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="n-sourceUrl"
					>
						Source URL <span className="text-red-400">*</span>
					</label>
					<Input
						id="n-sourceUrl"
						onChange={(e) => set("sourceUrl", e.target.value)}
						required
						type="url"
						value={form.sourceUrl}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="n-sourceName"
					>
						Source name <span className="text-red-400">*</span>
					</label>
					<Input
						id="n-sourceName"
						onChange={(e) => set("sourceName", e.target.value)}
						required
						value={form.sourceName}
					/>
				</div>
			</div>
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="n-postedAt"
					>
						Posted at <span className="text-red-400">*</span>
					</label>
					<Input
						id="n-postedAt"
						onChange={(e) => set("postedAt", e.target.value)}
						required
						type="date"
						value={form.postedAt.slice(0, 10)}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="n-status"
					>
						Status
					</label>
					<NativeSelect
						className="w-full"
						id="n-status"
						onChange={(e) =>
							set("status", e.target.value as NewsInput["status"])
						}
						value={form.status}
					>
						<NativeSelectOption value="draft">draft</NativeSelectOption>
						<NativeSelectOption value="published">published</NativeSelectOption>
					</NativeSelect>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="n-topics"
				>
					Topics <span className="text-foreground/30">(comma-separated)</span>
				</label>
				<Input
					id="n-topics"
					onChange={(e) => set("topics", e.target.value)}
					placeholder="ai, tools, releases"
					value={form.topics}
				/>
			</div>
			<div className="flex gap-2 pt-1">
				<Button disabled={saving} type="submit">
					{saving ? "Saving…" : submitLabel}
				</Button>
				<Button onClick={onCancel} type="button" variant="ghost">
					Cancel
				</Button>
			</div>
		</form>
	);
}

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
				<>
					<DropdownMenuItem
						onClick={() => {
							setFormError(null);
							setEditItem(row);
						}}
					>
						<EditIcon className="mr-2 size-3.5" />
						Edit
					</DropdownMenuItem>
					<DropdownMenuItem
						disabled={processingId === row._id}
						onClick={() => handleProcess(row._id)}
					>
						<BotIcon className="mr-2 size-3.5" />
						{processingId === row._id ? "Processing…" : "Process AI"}
					</DropdownMenuItem>
					{row.status === "draft" ? (
						<DropdownMenuItem
							onClick={async () => {
								patchCache((prev) =>
									prev.map((r) =>
										r._id === row._id ? { ...r, status: "published" } : r
									)
								);
								const result = await publishNewsAction(row._id);
								if (!result.ok) {
									invalidate();
									toast.error(result.error ?? "Failed");
									return;
								}
								toast.success("Published");
							}}
						>
							<CheckCircleIcon className="mr-2 size-3.5" />
							Publish
						</DropdownMenuItem>
					) : (
						<DropdownMenuItem
							onClick={async () => {
								patchCache((prev) =>
									prev.map((r) =>
										r._id === row._id ? { ...r, status: "draft" } : r
									)
								);
								const result = await unpublishNewsAction(row._id);
								if (!result.ok) {
									invalidate();
									toast.error(result.error ?? "Failed");
									return;
								}
								toast.success("Unpublished");
							}}
						>
							<ArchiveIcon className="mr-2 size-3.5" />
							Unpublish
						</DropdownMenuItem>
					)}
					<DropdownMenuSeparator />
					<DropdownMenuItem
						onClick={async () => {
							const confirmed = await confirm({
								title: `Delete "${row.title}"?`,
								description:
									"This news item is deleted permanently. This cannot be undone.",
								actionLabel: "Delete news item",
								destructive: true,
							});
							if (!confirmed) {
								return;
							}
							patchCache((prev) => prev.filter((r) => r._id !== row._id));
							const result = await deleteNewsAction(row._id);
							if (!result.ok) {
								invalidate();
								toast.error(result.error ?? "Failed");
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
