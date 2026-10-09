import { adminMiddleware } from "@/middleware/auth";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircleIcon, ArchiveIcon, EditIcon, TrashIcon, BotIcon } from "lucide-react";
import * as React from "react";
import { DataGrid } from "@/components/data-grid/data-grid";
import { getDataGridSelectColumn } from "@/components/data-grid/data-grid-select-column";
import { DataGridFilterMenu } from "@/components/data-grid/data-grid-filter-menu";
import { DataGridSortMenu } from "@/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@/components/data-grid/data-grid-view-menu";
import { useDataGrid } from "@/hooks/use-data-grid";
import { Button } from "@updatenight/ui/components/button";
import { Label } from "@updatenight/ui/components/label";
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
import { Textarea } from "@updatenight/ui/components/textarea";
import { NativeSelect, NativeSelectOption } from "@updatenight/ui/components/native-select";
import { sileo } from "sileo";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface NewsRow {
	_id: string;
	title: string;
	summary: string;
	sourceUrl: string;
	sourceName: string;
	postedAt: string;
	topics: string[];
	status: string;
	aiProcessed: boolean;
	sourceKind?: string;
	createdAt: string;
}

interface NewsInput {
	title: string;
	summary: string;
	sourceUrl: string;
	sourceName: string;
	postedAt: string;
	topics: string;
	status: "draft" | "published";
}

const EMPTY_NEWS_FORM: NewsInput = {
	title: "",
	summary: "",
	sourceUrl: "",
	sourceName: "",
	postedAt: new Date().toISOString().slice(0, 10),
	topics: "",
	status: "draft",
};

// ---------------------------------------------------------------------------
// Server functions
// ---------------------------------------------------------------------------

const fetchAdminNews = createServerFn({ method: "GET" }).middleware([adminMiddleware])
	.inputValidator((data: { status?: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			const filter = data.status ? { status: data.status } : {};
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const rawNews = await (News.find(filter).sort({ postedAt: -1 }).limit(500).lean() as Promise<any[]>);
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			return rawNews.map((n: any): NewsRow => ({
				_id: n._id.toString(),
				title: n.title ?? "",
				summary: n.summary ?? "",
				sourceUrl: n.sourceUrl ?? "",
				sourceName: n.sourceName ?? "",
				postedAt: n.postedAt ? new Date(n.postedAt).toISOString() : "",
				topics: n.topics ?? [],
				status: n.status ?? "draft",
				aiProcessed: n.aiProcessed ?? false,
				sourceKind: n.source?.kind,
				createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : "",
			}));
		} catch {
			return [] as NewsRow[];
		}
	});

const createNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: NewsInput) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			await News.create({
				title: data.title.trim(),
				summary: data.summary.trim(),
				sourceUrl: data.sourceUrl.trim(),
				sourceName: data.sourceName.trim(),
				postedAt: new Date(data.postedAt),
				ingestedAt: new Date(),
				topics: data.topics.split(",").map((s) => s.trim()).filter(Boolean),
				status: data.status,
				source: { kind: "manual" },
			});
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Failed to create" };
		}
	});

const updateNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string } & Partial<NewsInput>) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			const { id, ...rest } = data;
			const patch: Record<string, unknown> = {};
			if (rest.title !== undefined) patch.title = rest.title.trim();
			if (rest.summary !== undefined) patch.summary = rest.summary.trim();
			if (rest.sourceUrl !== undefined) patch.sourceUrl = rest.sourceUrl.trim();
			if (rest.sourceName !== undefined) patch.sourceName = rest.sourceName.trim();
			if (rest.postedAt !== undefined) patch.postedAt = new Date(rest.postedAt);
			if (rest.topics !== undefined) patch.topics = rest.topics.split(",").map((s) => s.trim()).filter(Boolean);
			if (rest.status !== undefined) patch.status = rest.status;
			await News.findByIdAndUpdate(id, { $set: patch });
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Failed to update" };
		}
	});

const publishNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			await News.findByIdAndUpdate(data.id, { $set: { status: "published" } });
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Failed to publish" };
		}
	});

const unpublishNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			await News.findByIdAndUpdate(data.id, { $set: { status: "draft" } });
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Failed to unpublish" };
		}
	});

const deleteNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			await News.findByIdAndDelete(data.id);
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Failed to delete" };
		}
	});

const bulkDeleteNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			await News.deleteMany({ _id: { $in: data.ids } });
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Failed to delete" };
		}
	});

const bulkPublishNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			await News.updateMany({ _id: { $in: data.ids } }, { $set: { status: "published" } });
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Failed" };
		}
	});

const processNewsFn = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { processNewsById } = await import("@updatenight/ai");
			return processNewsById(data.id);
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Process failed" };
		}
	});

const bulkProcessNewsFn = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		try {
			const { processNewsById } = await import("@updatenight/ai");
			await Promise.allSettled(data.ids.map((id) => processNewsById(id)));
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Process failed" };
		}
	});

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute("/admin/news")({
	component: AdminNews,
});

const NEWS_QUERY_KEY = ["admin", "news"] as const;

// ---------------------------------------------------------------------------
// NewsForm
// ---------------------------------------------------------------------------

interface NewsFormProps {
	initial: NewsInput;
	submitLabel: string;
	onSubmit: (values: NewsInput) => Promise<void>;
	onCancel: () => void;
	error: string | null;
	saving: boolean;
}

function NewsForm({ initial, submitLabel, onSubmit, onCancel, error, saving }: NewsFormProps) {
	const [form, setForm] = React.useState<NewsInput>(initial);

	function set<K extends keyof NewsInput>(key: K, value: NewsInput[K]) {
		setForm((prev) => ({ ...prev, [key]: value }));
	}

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		await onSubmit(form);
	}

	return (
		<form className="space-y-4" onSubmit={handleSubmit}>
			{error && (
				<div className="rounded bg-red-500/10 px-3 py-2 text-red-400 text-sm">{error}</div>
			)}
			<div className="flex flex-col gap-1">
				<Label className="text-foreground/50 text-xs font-normal" htmlFor="n-title">Title <span className="text-red-400">*</span></Label>
				<Input id="n-title" onChange={(e) => set("title", e.target.value)} required value={form.title} />
			</div>
			<div className="flex flex-col gap-1">
				<Label className="text-foreground/50 text-xs font-normal" htmlFor="n-summary">Summary <span className="text-red-400">*</span></Label>
				<Textarea className="resize-y" id="n-summary" onChange={(e) => set("summary", e.target.value)} required rows={3} value={form.summary} />
			</div>
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="n-sourceUrl">Source URL <span className="text-red-400">*</span></Label>
					<Input id="n-sourceUrl" onChange={(e) => set("sourceUrl", e.target.value)} required type="url" value={form.sourceUrl} />
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="n-sourceName">Source name <span className="text-red-400">*</span></Label>
					<Input id="n-sourceName" onChange={(e) => set("sourceName", e.target.value)} required value={form.sourceName} />
				</div>
			</div>
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="n-postedAt">Posted at <span className="text-red-400">*</span></Label>
					<Input id="n-postedAt" onChange={(e) => set("postedAt", e.target.value)} required type="date" value={form.postedAt.slice(0, 10)} />
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="n-status">Status</Label>
					<NativeSelect id="n-status" onChange={(e) => set("status", e.target.value as NewsInput["status"])} value={form.status}>
						<NativeSelectOption value="draft">draft</NativeSelectOption>
						<NativeSelectOption value="published">published</NativeSelectOption>
					</NativeSelect>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<Label className="text-foreground/50 text-xs font-normal" htmlFor="n-topics">
					Topics <span className="text-foreground/30">(comma-separated)</span>
				</Label>
				<Input id="n-topics" onChange={(e) => set("topics", e.target.value)} placeholder="ai, tools, releases" value={form.topics} />
			</div>
			<div className="flex gap-2 pt-1">
				<Button disabled={saving} size="sm" type="submit">{saving ? "Saving…" : submitLabel}</Button>
				<Button onClick={onCancel} size="sm" type="button" variant="ghost">Cancel</Button>
			</div>
		</form>
	);
}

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
				<span className="px-2 text-xs text-muted-foreground">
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
			<span className="px-2 text-xs text-muted-foreground">
				{new Date(getValue() as string).toLocaleDateString()}
			</span>
		),
	},
	{
		accessorKey: "sourceKind",
		header: "Kind",
		size: 90,
		cell: ({ getValue }) => (
			<span className="px-2 text-xs text-muted-foreground">{(getValue() as string) ?? "manual"}</span>
		),
	},
	{
		accessorKey: "aiProcessed",
		header: "AI",
		size: 80,
		cell: ({ getValue }) => {
			const processed = getValue() as boolean;
			return (
				<span className={`px-2 text-xs ${processed ? "text-green-500" : "text-muted-foreground"}`}>
					{processed ? "done" : "pending"}
				</span>
			);
		},
	},
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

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

function AdminNews() {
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
					<DropdownMenuItem onSelect={() => { setFormError(null); setEditItem(row); }}>
						<EditIcon className="mr-2 size-3.5" />
						Edit
					</DropdownMenuItem>
					<DropdownMenuItem disabled={processingId === row._id} onSelect={() => handleProcess(row._id)}>
						<BotIcon className="mr-2 size-3.5" />
						{processingId === row._id ? "Processing…" : "Process AI"}
					</DropdownMenuItem>
					{row.status === "draft" ? (
						<DropdownMenuItem
							onSelect={async () => {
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
							onSelect={async () => {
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
						onSelect={async () => {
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
