"use client";

import {
	ArchiveIcon,
	BotIcon,
	CheckCircleIcon,
	EditIcon,
	TrashIcon,
} from "lucide-react";
import { type FormEvent, useState } from "react";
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

const STATUS_COLOR: Record<string, string> = {
	draft: "text-yellow-500",
	published: "text-emerald-500",
};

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
				<input
					className="rounded border border-input bg-background px-2 py-1.5 text-sm"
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
				<textarea
					className="resize-y rounded border border-input bg-background px-2 py-1.5 text-sm"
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
					<input
						className="rounded border border-input bg-background px-2 py-1.5 text-sm"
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
					<input
						className="rounded border border-input bg-background px-2 py-1.5 text-sm"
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
					<input
						className="rounded border border-input bg-background px-2 py-1.5 text-sm"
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
					<select
						className="rounded border border-input bg-background px-2 py-1.5 text-sm"
						id="n-status"
						onChange={(e) =>
							set("status", e.target.value as NewsInput["status"])
						}
						value={form.status}
					>
						<option value="draft">draft</option>
						<option value="published">published</option>
					</select>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="n-topics"
				>
					Topics <span className="text-foreground/30">(comma-separated)</span>
				</label>
				<input
					className="rounded border border-input bg-background px-2 py-1.5 text-sm"
					id="n-topics"
					onChange={(e) => set("topics", e.target.value)}
					placeholder="ai, tools, releases"
					value={form.topics}
				/>
			</div>
			<div className="flex gap-2 pt-1">
				<button
					className="rounded bg-foreground px-3 py-1.5 text-background text-sm disabled:opacity-50"
					disabled={saving}
					type="submit"
				>
					{saving ? "Saving…" : submitLabel}
				</button>
				<button
					className="rounded px-3 py-1.5 text-foreground/60 text-sm hover:text-foreground"
					onClick={onCancel}
					type="button"
				>
					Cancel
				</button>
			</div>
		</form>
	);
}

// ---------------------------------------------------------------------------
// Row actions dropdown
// ---------------------------------------------------------------------------

interface RowActionsProps {
	onDelete: (row: NewsRow) => void;
	onEdit: (row: NewsRow) => void;
	onProcess: (id: string) => Promise<void>;
	onPublish: (id: string) => Promise<void>;
	onUnpublish: (id: string) => Promise<void>;
	processingId: string | null;
	row: NewsRow;
}

function RowActions({
	row,
	processingId,
	onEdit,
	onProcess,
	onPublish,
	onUnpublish,
	onDelete,
}: RowActionsProps) {
	const [open, setOpen] = useState(false);

	return (
		<div className="relative">
			<button
				className="rounded px-2 py-0.5 text-foreground/40 text-xs hover:text-foreground/70"
				onClick={() => setOpen((v) => !v)}
				type="button"
			>
				•••
			</button>
			{open && (
				<>
					<button
						aria-label="Close menu"
						className="fixed inset-0 z-10 cursor-default"
						onClick={() => setOpen(false)}
						onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
						type="button"
					/>
					<div className="absolute right-0 z-20 mt-1 w-44 rounded-md border border-foreground/10 bg-background py-1 shadow-lg">
						<button
							className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-foreground/5"
							onClick={() => {
								setOpen(false);
								onEdit(row);
							}}
							type="button"
						>
							<EditIcon className="size-3.5" />
							Edit
						</button>
						<button
							className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-foreground/5 disabled:opacity-40"
							disabled={processingId === row._id}
							onClick={async () => {
								setOpen(false);
								await onProcess(row._id);
							}}
							type="button"
						>
							<BotIcon className="size-3.5" />
							{processingId === row._id ? "Processing…" : "Process AI"}
						</button>
						{row.status === "draft" ? (
							<button
								className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-foreground/5"
								onClick={async () => {
									setOpen(false);
									await onPublish(row._id);
								}}
								type="button"
							>
								<CheckCircleIcon className="size-3.5" />
								Publish
							</button>
						) : (
							<button
								className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-foreground/5"
								onClick={async () => {
									setOpen(false);
									await onUnpublish(row._id);
								}}
								type="button"
							>
								<ArchiveIcon className="size-3.5" />
								Unpublish
							</button>
						)}
						<hr className="my-1 border-foreground/10" />
						<button
							className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-red-500 text-sm hover:bg-red-500/5"
							onClick={() => {
								setOpen(false);
								onDelete(row);
							}}
							type="button"
						>
							<TrashIcon className="size-3.5" />
							Delete
						</button>
					</div>
				</>
			)}
		</div>
	);
}

// ---------------------------------------------------------------------------
// Main client component
// ---------------------------------------------------------------------------

interface NewsClientProps {
	initialData: NewsRow[];
}

export function NewsClient({ initialData }: NewsClientProps) {
	const [data, setData] = useState<NewsRow[]>(initialData);
	const [search, setSearch] = useState("");
	const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
	const [createOpen, setCreateOpen] = useState(false);
	const [editItem, setEditItem] = useState<NewsRow | null>(null);
	const [saving, setSaving] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	const [bulkBusy, setBulkBusy] = useState(false);
	const [processingId, setProcessingId] = useState<string | null>(null);
	const [pendingDelete, setPendingDelete] = useState<NewsRow | null>(null);
	const [pendingBulkDelete, setPendingBulkDelete] = useState(false);

	async function refresh() {
		const rows = await fetchAdminNews();
		setData(rows);
	}

	function patchData(updater: (prev: NewsRow[]) => NewsRow[]) {
		setData((prev) => updater(prev));
	}

	const filtered = data.filter(
		(r) =>
			!search ||
			r.title.toLowerCase().includes(search.toLowerCase()) ||
			r.sourceName.toLowerCase().includes(search.toLowerCase()) ||
			r.topics.some((t) => t.toLowerCase().includes(search.toLowerCase()))
	);

	function toggleSelect(id: string) {
		setSelectedIds((prev) => {
			const next = new Set(prev);
			if (next.has(id)) {
				next.delete(id);
			} else {
				next.add(id);
			}
			return next;
		});
	}

	function toggleSelectAll() {
		if (selectedIds.size === filtered.length) {
			setSelectedIds(new Set());
		} else {
			setSelectedIds(new Set(filtered.map((r) => r._id)));
		}
	}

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
			await refresh();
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
			await refresh();
		} finally {
			setSaving(false);
		}
	}

	async function handleProcess(id: string) {
		setProcessingId(id);
		try {
			await processNewsAction(id);
			patchData((prev) =>
				prev.map((r) => (r._id === id ? { ...r, aiProcessed: true } : r))
			);
		} finally {
			setProcessingId(null);
		}
	}

	async function handlePublish(id: string) {
		patchData((prev) =>
			prev.map((r) => (r._id === id ? { ...r, status: "published" } : r))
		);
		const result = await publishNewsAction(id);
		if (!result.ok) {
			await refresh();
		}
	}

	async function handleUnpublish(id: string) {
		patchData((prev) =>
			prev.map((r) => (r._id === id ? { ...r, status: "draft" } : r))
		);
		const result = await unpublishNewsAction(id);
		if (!result.ok) {
			await refresh();
		}
	}

	function handleDelete(row: NewsRow) {
		setPendingDelete(row);
	}

	async function confirmDelete() {
		if (!pendingDelete) {
			return;
		}
		const row = pendingDelete;
		setPendingDelete(null);
		patchData((prev) => prev.filter((r) => r._id !== row._id));
		const result = await deleteNewsAction(row._id);
		if (!result.ok) {
			await refresh();
		}
	}

	async function handleBulkProcess() {
		const ids = [...selectedIds];
		if (!ids.length) {
			return;
		}
		setBulkBusy(true);
		try {
			await bulkProcessNewsAction(ids);
			patchData((prev) =>
				prev.map((r) =>
					selectedIds.has(r._id) ? { ...r, aiProcessed: true } : r
				)
			);
			setSelectedIds(new Set());
		} finally {
			setBulkBusy(false);
		}
	}

	async function handleBulkPublish() {
		const ids = [...selectedIds];
		if (!ids.length) {
			return;
		}
		setBulkBusy(true);
		try {
			patchData((prev) =>
				prev.map((r) =>
					selectedIds.has(r._id) ? { ...r, status: "published" } : r
				)
			);
			await bulkPublishNewsAction(ids);
			setSelectedIds(new Set());
		} finally {
			setBulkBusy(false);
		}
	}

	function handleBulkDelete() {
		if (!selectedIds.size) {
			return;
		}
		setPendingBulkDelete(true);
	}

	async function confirmBulkDelete() {
		const ids = [...selectedIds];
		setPendingBulkDelete(false);
		setBulkBusy(true);
		try {
			patchData((prev) => prev.filter((r) => !selectedIds.has(r._id)));
			await bulkDeleteNewsAction(ids);
			setSelectedIds(new Set());
		} finally {
			setBulkBusy(false);
		}
	}

	return (
		<div className="flex flex-col gap-4 p-4">
			{/* Header */}
			<div className="flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">News</h1>
				<button
					className="rounded bg-foreground px-3 py-1.5 text-background text-sm"
					onClick={() => {
						setFormError(null);
						setCreateOpen(true);
					}}
					type="button"
				>
					+ New item
				</button>
			</div>

			{/* Toolbar */}
			<div className="flex items-center gap-2">
				<input
					className="rounded border border-foreground/10 bg-background px-2 py-1.5 text-sm placeholder:text-foreground/30 focus:outline-none"
					onChange={(e) => setSearch(e.target.value)}
					placeholder="Search news…"
					type="search"
					value={search}
				/>
				<span className="ml-auto text-foreground/40 text-xs">
					{filtered.length} items
				</span>
				{selectedIds.size > 0 && (
					<div className="flex items-center gap-2">
						<span className="text-muted-foreground text-sm">
							{selectedIds.size} selected
						</span>
						<button
							className="rounded border border-foreground/20 px-2.5 py-1 text-xs disabled:opacity-40"
							disabled={bulkBusy}
							onClick={handleBulkProcess}
							type="button"
						>
							Process AI
						</button>
						<button
							className="rounded bg-foreground px-2.5 py-1 text-background text-xs disabled:opacity-40"
							disabled={bulkBusy}
							onClick={handleBulkPublish}
							type="button"
						>
							Publish
						</button>
						<button
							className="rounded bg-red-500 px-2.5 py-1 text-white text-xs disabled:opacity-40"
							disabled={bulkBusy}
							onClick={handleBulkDelete}
							type="button"
						>
							Delete
						</button>
					</div>
				)}
			</div>

			{/* Table */}
			<div className="overflow-x-auto rounded-md border border-foreground/10">
				<table className="w-full text-sm">
					<thead className="border-foreground/10 border-b bg-foreground/5">
						<tr>
							<th className="px-3 py-2 text-left">
								<input
									checked={
										selectedIds.size === filtered.length && filtered.length > 0
									}
									onChange={toggleSelectAll}
									type="checkbox"
								/>
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Title
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Status
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Source
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Topics
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Posted
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Kind
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								AI
							</th>
							<th className="px-3 py-2" />
						</tr>
					</thead>
					<tbody>
						{filtered.map((row) => (
							<tr
								className="border-foreground/5 border-b hover:bg-foreground/5"
								key={row._id}
							>
								<td className="px-3 py-2">
									<input
										checked={selectedIds.has(row._id)}
										onChange={() => toggleSelect(row._id)}
										type="checkbox"
									/>
								</td>
								<td className="max-w-xs px-3 py-2">
									<div className="line-clamp-2 font-medium">{row.title}</div>
								</td>
								<td className="px-3 py-2">
									<span
										className={`font-medium text-xs ${STATUS_COLOR[row.status] ?? ""}`}
									>
										{row.status}
									</span>
								</td>
								<td className="px-3 py-2 text-foreground/60">
									{row.sourceName}
								</td>
								<td className="px-3 py-2 text-muted-foreground text-xs">
									{row.topics.join(", ")}
								</td>
								<td className="px-3 py-2 text-muted-foreground text-xs">
									{row.postedAt
										? new Date(row.postedAt).toLocaleDateString()
										: "–"}
								</td>
								<td className="px-3 py-2 text-muted-foreground text-xs">
									{row.sourceKind ?? "manual"}
								</td>
								<td className="px-3 py-2">
									<span
										className={`text-xs ${row.aiProcessed ? "text-emerald-500" : "text-muted-foreground"}`}
									>
										{row.aiProcessed ? "done" : "pending"}
									</span>
								</td>
								<td className="px-3 py-2">
									<RowActions
										onDelete={handleDelete}
										onEdit={(r) => {
											setFormError(null);
											setEditItem(r);
										}}
										onProcess={handleProcess}
										onPublish={handlePublish}
										onUnpublish={handleUnpublish}
										processingId={processingId}
										row={row}
									/>
								</td>
							</tr>
						))}
						{filtered.length === 0 && (
							<tr>
								<td
									className="px-3 py-8 text-center text-foreground/30 text-sm"
									colSpan={9}
								>
									No news items found.
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			{/* Create dialog */}
			{createOpen && (
				<div
					aria-label="New news item"
					aria-modal="true"
					className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
					role="dialog"
				>
					<button
						aria-label="Close dialog"
						className="absolute inset-0 cursor-default"
						onClick={() => {
							setCreateOpen(false);
							setFormError(null);
						}}
						type="button"
					/>
					<div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-foreground/10 bg-background p-6 shadow-xl">
						<h2 className="mb-4 font-semibold text-lg">New news item</h2>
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
					</div>
				</div>
			)}

			{/* Edit dialog */}
			{editItem && (
				<div
					aria-label={`Edit news item: ${editItem.title}`}
					aria-modal="true"
					className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
					role="dialog"
				>
					<button
						aria-label="Close dialog"
						className="absolute inset-0 cursor-default"
						onClick={() => {
							setEditItem(null);
							setFormError(null);
						}}
						type="button"
					/>
					<div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-foreground/10 bg-background p-6 shadow-xl">
						<h2 className="mb-4 font-semibold text-lg">
							Edit: {editItem.title}
						</h2>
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
					</div>
				</div>
			)}

			{/* Single delete confirm */}
			{pendingDelete && (
				<div
					aria-label="Confirm delete"
					aria-modal="true"
					className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
					role="dialog"
				>
					<div className="relative w-full max-w-sm rounded-lg border border-foreground/10 bg-background p-6 shadow-xl">
						<p className="mb-4 text-sm">
							Delete <strong>&ldquo;{pendingDelete.title}&rdquo;</strong>?
						</p>
						<div className="flex gap-2">
							<button
								className="rounded bg-red-500 px-3 py-1.5 text-sm text-white"
								onClick={confirmDelete}
								type="button"
							>
								Delete
							</button>
							<button
								className="rounded px-3 py-1.5 text-foreground/60 text-sm hover:text-foreground"
								onClick={() => setPendingDelete(null)}
								type="button"
							>
								Cancel
							</button>
						</div>
					</div>
				</div>
			)}

			{/* Bulk delete confirm */}
			{pendingBulkDelete && (
				<div
					aria-label="Confirm bulk delete"
					aria-modal="true"
					className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
					role="dialog"
				>
					<div className="relative w-full max-w-sm rounded-lg border border-foreground/10 bg-background p-6 shadow-xl">
						<p className="mb-4 text-sm">
							Delete <strong>{selectedIds.size}</strong>{" "}
							{selectedIds.size === 1 ? "news item" : "news items"}?
						</p>
						<div className="flex gap-2">
							<button
								className="rounded bg-red-500 px-3 py-1.5 text-sm text-white"
								onClick={confirmBulkDelete}
								type="button"
							>
								Delete
							</button>
							<button
								className="rounded px-3 py-1.5 text-foreground/60 text-sm hover:text-foreground"
								onClick={() => setPendingBulkDelete(false)}
								type="button"
							>
								Cancel
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
