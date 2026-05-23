"use client";

import {
	ArchiveIcon,
	BotIcon,
	CheckCircleIcon,
	EditIcon,
	FlagIcon,
	TrashIcon,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import type { EntryInput, EntryRow, UpdateRequestRow } from "./actions";
import {
	archiveEntryAction,
	bulkArchiveEntriesAction,
	bulkHardDeleteEntriesAction,
	bulkProcessEntriesAction,
	bulkPublishEntriesAction,
	createEntryAction,
	fetchAdminEntries,
	fetchEntryUpdateRequestsAction,
	hardDeleteEntryAction,
	processEntryAction,
	publishEntryAction,
	resolveUpdateRequestAction,
	updateEntryAction,
} from "./actions";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

const EMPTY_FORM: EntryInput = {
	kind: "tool",
	name: "",
	slug: "",
	tagline: "",
	description: "",
	homepageUrl: "",
	repoUrl: "",
	docsUrl: "",
	installSnippet: "",
	categories: "",
	tags: "",
	pricing: "unknown",
	featured: false,
	status: "draft",
	bodyOverview: "",
	bodyUseCases: "",
	bodyKeyFeatures: "",
	bodyLimitations: "",
	bodyGettingStarted: "",
};

function entryToFormValues(entry: EntryRow): EntryInput {
	return {
		kind: entry.kind as EntryInput["kind"],
		name: entry.name,
		slug: entry.slug,
		tagline: entry.tagline,
		description: entry.description,
		homepageUrl: entry.homepageUrl,
		repoUrl: entry.repoUrl,
		docsUrl: entry.docsUrl,
		installSnippet: entry.installSnippet,
		categories: entry.categories.join(", "),
		tags: entry.tags.join(", "),
		pricing: entry.pricing as EntryInput["pricing"],
		featured: entry.featured,
		status: entry.status as EntryInput["status"],
		bodyOverview: entry.body?.overview ?? "",
		bodyUseCases: entry.body?.useCases ?? "",
		bodyKeyFeatures: (entry.body?.keyFeatures ?? []).join("\n"),
		bodyLimitations: entry.body?.limitations ?? "",
		bodyGettingStarted: entry.body?.gettingStarted ?? "",
	};
}

function getStatusClass(status: string): string {
	if (status === "pending") {
		return "bg-amber-500/15 text-amber-500";
	}
	if (status === "resolved") {
		return "bg-emerald-500/15 text-emerald-500";
	}
	return "bg-foreground/10 text-muted-foreground";
}

const STATUS_COLOR: Record<string, string> = {
	draft: "text-yellow-500",
	published: "text-emerald-500",
	archived: "text-foreground/30",
};

const REASON_LABELS: Record<string, string> = {
	"outdated-info": "Outdated information",
	"wrong-pricing": "Wrong pricing",
	"broken-links": "Broken links",
	"missing-features": "Missing features",
	"incorrect-description": "Incorrect description",
	other: "Other",
};

// ---------------------------------------------------------------------------
// EntryForm
// ---------------------------------------------------------------------------

interface EntryFormProps {
	error: string | null;
	initial: EntryInput;
	onCancel: () => void;
	onSubmit: (values: EntryInput) => Promise<void>;
	saving: boolean;
	submitLabel: string;
}

function EntryForm({
	initial,
	submitLabel,
	onSubmit,
	onCancel,
	error,
	saving,
}: EntryFormProps) {
	const [form, setForm] = useState<EntryInput>(initial);
	const [autoSlug, setAutoSlug] = useState(!initial.slug);

	function set<K extends keyof EntryInput>(key: K, value: EntryInput[K]) {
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

			<div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-kind"
					>
						Kind
					</label>
					<select
						className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
						id="f-kind"
						onChange={(e) => set("kind", e.target.value as EntryInput["kind"])}
						value={form.kind}
					>
						<option value="tool">tool</option>
						<option value="skill">skill</option>
						<option value="mcp">mcp</option>
					</select>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-status"
					>
						Status
					</label>
					<select
						className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
						id="f-status"
						onChange={(e) =>
							set("status", e.target.value as EntryInput["status"])
						}
						value={form.status}
					>
						<option value="draft">draft</option>
						<option value="published">published</option>
						<option value="archived">archived</option>
					</select>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-pricing"
					>
						Pricing
					</label>
					<select
						className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
						id="f-pricing"
						onChange={(e) =>
							set("pricing", e.target.value as EntryInput["pricing"])
						}
						value={form.pricing}
					>
						<option value="free">free</option>
						<option value="freemium">freemium</option>
						<option value="paid">paid</option>
						<option value="open-source">open-source</option>
						<option value="unknown">unknown</option>
					</select>
				</div>
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-name"
					>
						Name <span className="text-red-400">*</span>
					</label>
					<input
						className="rounded border border-input bg-background px-2 py-1.5 text-sm"
						id="f-name"
						onChange={(e) => {
							const newName = e.target.value;
							set("name", newName);
							if (autoSlug) {
								set("slug", slugify(newName));
							}
						}}
						required
						type="text"
						value={form.name}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-slug"
					>
						Slug <span className="text-red-400">*</span>
					</label>
					<input
						className="rounded border border-input bg-background px-2 py-1.5 text-sm"
						id="f-slug"
						onChange={(e) => {
							setAutoSlug(false);
							set("slug", e.target.value);
						}}
						placeholder="auto-generated from name"
						type="text"
						value={form.slug}
					/>
				</div>
			</div>

			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="f-tagline"
				>
					Tagline <span className="text-red-400">*</span>
				</label>
				<input
					className="rounded border border-input bg-background px-2 py-1.5 text-sm"
					id="f-tagline"
					onChange={(e) => set("tagline", e.target.value)}
					required
					type="text"
					value={form.tagline}
				/>
			</div>

			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="f-description"
				>
					Description
				</label>
				<textarea
					className="resize-y rounded border border-input bg-background px-2 py-1.5 text-sm"
					id="f-description"
					onChange={(e) => set("description", e.target.value)}
					rows={3}
					value={form.description}
				/>
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-homepageUrl"
					>
						Homepage URL <span className="text-red-400">*</span>
					</label>
					<input
						className="rounded border border-input bg-background px-2 py-1.5 text-sm"
						id="f-homepageUrl"
						onChange={(e) => set("homepageUrl", e.target.value)}
						required
						type="url"
						value={form.homepageUrl}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-repoUrl"
					>
						Repo URL
					</label>
					<input
						className="rounded border border-input bg-background px-2 py-1.5 text-sm"
						id="f-repoUrl"
						onChange={(e) => set("repoUrl", e.target.value)}
						type="url"
						value={form.repoUrl}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-docsUrl"
					>
						Docs URL
					</label>
					<input
						className="rounded border border-input bg-background px-2 py-1.5 text-sm"
						id="f-docsUrl"
						onChange={(e) => set("docsUrl", e.target.value)}
						type="url"
						value={form.docsUrl}
					/>
				</div>
			</div>

			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="f-installSnippet"
				>
					Install snippet
				</label>
				<textarea
					className="resize-y rounded border border-input bg-background px-2 py-1.5 font-mono text-sm"
					id="f-installSnippet"
					onChange={(e) => set("installSnippet", e.target.value)}
					rows={2}
					value={form.installSnippet}
				/>
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-categories"
					>
						Categories{" "}
						<span className="text-foreground/30">(comma-separated)</span>
					</label>
					<input
						className="rounded border border-input bg-background px-2 py-1.5 text-sm"
						id="f-categories"
						onChange={(e) => set("categories", e.target.value)}
						placeholder="ai, productivity, dev-tools"
						type="text"
						value={form.categories}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-tags"
					>
						Tags <span className="text-foreground/30">(comma-separated)</span>
					</label>
					<input
						className="rounded border border-input bg-background px-2 py-1.5 text-sm"
						id="f-tags"
						onChange={(e) => set("tags", e.target.value)}
						placeholder="open-source, cli"
						type="text"
						value={form.tags}
					/>
				</div>
			</div>

			<div className="flex items-center gap-2">
				<input
					checked={form.featured}
					id="f-featured"
					onChange={(e) => set("featured", e.target.checked)}
					type="checkbox"
				/>
				<label
					className="cursor-pointer font-normal text-foreground/70 text-sm"
					htmlFor="f-featured"
				>
					Featured
				</label>
			</div>

			<details className="group rounded border border-foreground/10">
				<summary className="cursor-pointer select-none px-3 py-2 font-medium text-foreground/50 text-xs hover:text-foreground/70">
					Body (detailed write-up)
				</summary>
				<div className="space-y-4 border-foreground/10 border-t p-3">
					<div className="flex flex-col gap-1">
						<label
							className="font-normal text-foreground/50 text-xs"
							htmlFor="f-bodyOverview"
						>
							Overview
						</label>
						<textarea
							className="resize-y rounded border border-input bg-background px-2 py-1.5 text-sm"
							id="f-bodyOverview"
							onChange={(e) => set("bodyOverview", e.target.value)}
							placeholder="3-5 sentence factual explanation of the tool..."
							rows={3}
							value={form.bodyOverview}
						/>
					</div>
					<div className="flex flex-col gap-1">
						<label
							className="font-normal text-foreground/50 text-xs"
							htmlFor="f-bodyUseCases"
						>
							Use Cases
						</label>
						<textarea
							className="resize-y rounded border border-input bg-background px-2 py-1.5 text-sm"
							id="f-bodyUseCases"
							onChange={(e) => set("bodyUseCases", e.target.value)}
							placeholder="Who uses it and when..."
							rows={2}
							value={form.bodyUseCases}
						/>
					</div>
					<div className="flex flex-col gap-1">
						<label
							className="font-normal text-foreground/50 text-xs"
							htmlFor="f-bodyKeyFeatures"
						>
							Key Features{" "}
							<span className="text-foreground/30">(one per line)</span>
						</label>
						<textarea
							className="resize-y rounded border border-input bg-background px-2 py-1.5 text-sm"
							id="f-bodyKeyFeatures"
							onChange={(e) => set("bodyKeyFeatures", e.target.value)}
							placeholder={
								"Supports streaming responses\nBuilt-in retry logic\nOpenAI-compatible API"
							}
							rows={4}
							value={form.bodyKeyFeatures}
						/>
					</div>
					<div className="flex flex-col gap-1">
						<label
							className="font-normal text-foreground/50 text-xs"
							htmlFor="f-bodyLimitations"
						>
							Limitations
						</label>
						<textarea
							className="resize-y rounded border border-input bg-background px-2 py-1.5 text-sm"
							id="f-bodyLimitations"
							onChange={(e) => set("bodyLimitations", e.target.value)}
							placeholder="Known constraints or gotchas..."
							rows={2}
							value={form.bodyLimitations}
						/>
					</div>
					<div className="flex flex-col gap-1">
						<label
							className="font-normal text-foreground/50 text-xs"
							htmlFor="f-bodyGettingStarted"
						>
							Getting Started
						</label>
						<textarea
							className="resize-y rounded border border-input bg-background px-2 py-1.5 text-sm"
							id="f-bodyGettingStarted"
							onChange={(e) => set("bodyGettingStarted", e.target.value)}
							placeholder="First steps beyond installation..."
							rows={2}
							value={form.bodyGettingStarted}
						/>
					</div>
				</div>
			</details>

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
// UpdateRequestsDialog
// ---------------------------------------------------------------------------

interface UpdateRequestsDialogProps {
	entryId: string;
	entryName: string;
	onClose: () => void;
	onResolved: () => void;
	open: boolean;
}

function UpdateRequestsDialog({
	entryId,
	entryName,
	open,
	onClose,
	onResolved,
}: UpdateRequestsDialogProps) {
	const [requests, setRequests] = useState<UpdateRequestRow[]>([]);

	useEffect(() => {
		if (!open) {
			return;
		}
		fetchEntryUpdateRequestsAction(entryId).then(setRequests);
	}, [open, entryId]);

	async function handleResolve(id: string, status: "resolved" | "dismissed") {
		await resolveUpdateRequestAction(id, status);
		const updated = await fetchEntryUpdateRequestsAction(entryId);
		setRequests(updated);
		onResolved();
	}

	if (!open) {
		return null;
	}

	return (
		<div
			aria-label={`Update requests for ${entryName}`}
			aria-modal="true"
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
			role="dialog"
		>
			<button
				aria-label="Close dialog"
				className="absolute inset-0 cursor-default"
				onClick={onClose}
				type="button"
			/>
			<div className="relative max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-lg border border-foreground/10 bg-background p-6 shadow-xl">
				<h2 className="mb-4 font-semibold text-lg">
					Update requests — {entryName}
				</h2>
				{requests.length === 0 ? (
					<p className="py-4 text-center text-muted-foreground text-sm">
						No update requests for this entry.
					</p>
				) : (
					<div className="space-y-3">
						{requests.map((req) => (
							<div
								className="space-y-2 rounded-md border border-foreground/10 p-3"
								key={req._id}
							>
								<div className="flex items-center justify-between gap-2">
									<span
										className={`rounded-full px-1.5 py-0.5 font-medium text-xs ${getStatusClass(req.status)}`}
									>
										{req.status}
									</span>
									<span className="text-muted-foreground text-xs">
										{new Date(req.createdAt).toLocaleDateString()}
									</span>
								</div>
								{req.reasons.length > 0 && (
									<div className="flex flex-wrap gap-1">
										{req.reasons.map((r) => (
											<span
												className="rounded bg-foreground/8 px-1.5 py-0.5 text-foreground/70 text-xs"
												key={r}
											>
												{REASON_LABELS[r] ?? r}
											</span>
										))}
									</div>
								)}
								{req.comment && (
									<p className="text-foreground/70 text-sm leading-relaxed">
										{req.comment}
									</p>
								)}
								{req.status === "pending" && (
									<div className="flex gap-2 pt-1">
										<button
											className="rounded border border-foreground/20 px-2.5 py-1 text-xs hover:bg-foreground/5"
											onClick={() => handleResolve(req._id, "resolved")}
											type="button"
										>
											Mark resolved
										</button>
										<button
											className="rounded px-2.5 py-1 text-foreground/60 text-xs hover:text-foreground"
											onClick={() => handleResolve(req._id, "dismissed")}
											type="button"
										>
											Dismiss
										</button>
									</div>
								)}
							</div>
						))}
					</div>
				)}
				<div className="mt-4 flex justify-end">
					<button
						className="rounded px-3 py-1.5 text-foreground/60 text-sm hover:text-foreground"
						onClick={onClose}
						type="button"
					>
						Close
					</button>
				</div>
			</div>
		</div>
	);
}

// ---------------------------------------------------------------------------
// Row actions dropdown
// ---------------------------------------------------------------------------

interface RowActionsProps {
	onArchive: (id: string) => Promise<void>;
	onDelete: (row: EntryRow) => void;
	onEdit: (row: EntryRow) => void;
	onProcess: (id: string) => Promise<void>;
	onPublish: (id: string) => Promise<void>;
	onViewRequests: (row: EntryRow) => void;
	row: EntryRow;
}

function RowActions({
	row,
	onEdit,
	onViewRequests,
	onPublish,
	onArchive,
	onProcess,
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
							Edit full form
						</button>
						<button
							className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-foreground/5"
							onClick={() => {
								setOpen(false);
								onViewRequests(row);
							}}
							type="button"
						>
							<FlagIcon className="size-3.5" />
							Update requests
							{row.pendingRequests > 0 && (
								<span className="ml-auto rounded-full bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-500 text-xs">
									{row.pendingRequests}
								</span>
							)}
						</button>
						<button
							className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-foreground/5 disabled:opacity-40"
							disabled={row.status === "published"}
							onClick={async () => {
								setOpen(false);
								await onPublish(row._id);
							}}
							type="button"
						>
							<CheckCircleIcon className="size-3.5" />
							Publish
						</button>
						<button
							className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-foreground/5 disabled:opacity-40"
							disabled={row.status === "archived"}
							onClick={async () => {
								setOpen(false);
								await onArchive(row._id);
							}}
							type="button"
						>
							<ArchiveIcon className="size-3.5" />
							Archive
						</button>
						<button
							className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-foreground/5"
							onClick={async () => {
								setOpen(false);
								await onProcess(row._id);
							}}
							type="button"
						>
							<BotIcon className="size-3.5" />
							Process AI
						</button>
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

interface EntriesClientProps {
	initialData: EntryRow[];
}

export function EntriesClient({ initialData }: EntriesClientProps) {
	const [data, setData] = useState<EntryRow[]>(initialData);
	const [search, setSearch] = useState("");
	const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
	const [createOpen, setCreateOpen] = useState(false);
	const [editEntry, setEditEntry] = useState<EntryRow | null>(null);
	const [requestsEntry, setRequestsEntry] = useState<EntryRow | null>(null);
	const [saving, setSaving] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	const [bulkBusy, setBulkBusy] = useState(false);
	const [pendingDelete, setPendingDelete] = useState<EntryRow | null>(null);
	const [pendingBulkDelete, setPendingBulkDelete] = useState(false);

	async function refresh() {
		const rows = await fetchAdminEntries();
		setData(rows);
	}

	function patchData(updater: (prev: EntryRow[]) => EntryRow[]) {
		setData((prev) => updater(prev));
	}

	const filtered = data.filter(
		(r) =>
			!search ||
			r.name.toLowerCase().includes(search.toLowerCase()) ||
			r.slug.toLowerCase().includes(search.toLowerCase()) ||
			r.tagline.toLowerCase().includes(search.toLowerCase())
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
			await refresh();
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
			await refresh();
		} finally {
			setSaving(false);
		}
	}

	async function handlePublish(id: string) {
		patchData((prev) =>
			prev.map((r) => (r._id === id ? { ...r, status: "published" } : r))
		);
		const result = await publishEntryAction(id);
		if (!result.ok) {
			await refresh();
		}
	}

	async function handleArchive(id: string) {
		patchData((prev) =>
			prev.map((r) => (r._id === id ? { ...r, status: "archived" } : r))
		);
		const result = await archiveEntryAction(id);
		if (!result.ok) {
			await refresh();
		}
	}

	async function handleProcess(id: string) {
		await processEntryAction(id);
		patchData((prev) =>
			prev.map((r) => (r._id === id ? { ...r, aiProcessed: true } : r))
		);
	}

	function handleDelete(row: EntryRow) {
		setPendingDelete(row);
	}

	async function confirmDelete() {
		if (!pendingDelete) {
			return;
		}
		const row = pendingDelete;
		setPendingDelete(null);
		patchData((prev) => prev.filter((r) => r._id !== row._id));
		const result = await hardDeleteEntryAction(row._id);
		if (!result.ok) {
			await refresh();
		}
	}

	async function handleBulkAction(
		action: "publish" | "archive" | "process" | "delete"
	) {
		const ids = [...selectedIds];
		if (!ids.length) {
			return;
		}
		if (action === "delete") {
			setPendingBulkDelete(true);
			return;
		}
		setBulkBusy(true);
		try {
			if (action === "publish") {
				patchData((prev) =>
					prev.map((r) =>
						selectedIds.has(r._id) ? { ...r, status: "published" } : r
					)
				);
				await bulkPublishEntriesAction(ids);
			} else if (action === "archive") {
				patchData((prev) =>
					prev.map((r) =>
						selectedIds.has(r._id) ? { ...r, status: "archived" } : r
					)
				);
				await bulkArchiveEntriesAction(ids);
			} else if (action === "process") {
				await bulkProcessEntriesAction(ids);
				patchData((prev) =>
					prev.map((r) =>
						selectedIds.has(r._id) ? { ...r, aiProcessed: true } : r
					)
				);
			} else {
				patchData((prev) => prev.filter((r) => !selectedIds.has(r._id)));
				await bulkHardDeleteEntriesAction(ids);
			}
			setSelectedIds(new Set());
		} finally {
			setBulkBusy(false);
		}
	}

	async function confirmBulkDelete() {
		const ids = [...selectedIds];
		setPendingBulkDelete(false);
		setBulkBusy(true);
		try {
			patchData((prev) => prev.filter((r) => !selectedIds.has(r._id)));
			await bulkHardDeleteEntriesAction(ids);
			setSelectedIds(new Set());
		} finally {
			setBulkBusy(false);
		}
	}

	return (
		<div className="flex flex-col gap-4 p-4">
			{/* Header */}
			<div className="flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Entries</h1>
				<button
					className="rounded bg-foreground px-3 py-1.5 text-background text-sm"
					onClick={() => {
						setFormError(null);
						setCreateOpen(true);
					}}
					type="button"
				>
					+ New entry
				</button>
			</div>

			{/* Toolbar */}
			<div className="flex items-center gap-2">
				<input
					className="rounded border border-foreground/10 bg-background px-2 py-1.5 text-sm placeholder:text-foreground/30 focus:outline-none"
					onChange={(e) => setSearch(e.target.value)}
					placeholder="Search entries…"
					type="search"
					value={search}
				/>
				<span className="ml-auto text-foreground/40 text-xs">
					{filtered.length} entries
				</span>
				{selectedIds.size > 0 && (
					<div className="flex items-center gap-2">
						<span className="text-muted-foreground text-sm">
							{selectedIds.size} selected
						</span>
						<button
							className="rounded border border-foreground/20 px-2.5 py-1 text-xs disabled:opacity-40"
							disabled={bulkBusy}
							onClick={() => handleBulkAction("process")}
							type="button"
						>
							Process AI
						</button>
						<button
							className="rounded bg-foreground px-2.5 py-1 text-background text-xs disabled:opacity-40"
							disabled={bulkBusy}
							onClick={() => handleBulkAction("publish")}
							type="button"
						>
							Publish
						</button>
						<button
							className="rounded border border-foreground/20 px-2.5 py-1 text-xs disabled:opacity-40"
							disabled={bulkBusy}
							onClick={() => handleBulkAction("archive")}
							type="button"
						>
							Archive
						</button>
						<button
							className="rounded bg-red-500 px-2.5 py-1 text-white text-xs disabled:opacity-40"
							disabled={bulkBusy}
							onClick={() => handleBulkAction("delete")}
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
								Name
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Kind
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Status
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Pricing
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Featured
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								AI
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Requests
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Tagline
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Slug
							</th>
							<th className="px-3 py-2 text-left font-medium text-foreground/70">
								Created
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
								<td className="px-3 py-2">
									<div className="font-medium">{row.name}</div>
								</td>
								<td className="px-3 py-2 text-foreground/60">{row.kind}</td>
								<td className="px-3 py-2">
									<span
										className={`font-medium text-xs ${STATUS_COLOR[row.status] ?? ""}`}
									>
										{row.status}
									</span>
								</td>
								<td className="px-3 py-2 text-foreground/60">{row.pricing}</td>
								<td className="px-3 py-2">
									<span
										className={`font-medium text-xs ${row.featured ? "text-emerald-500" : "text-muted-foreground"}`}
									>
										{row.featured ? "✓" : "–"}
									</span>
								</td>
								<td className="px-3 py-2">
									<span
										className={`font-medium text-xs ${row.aiProcessed ? "text-emerald-500" : "text-muted-foreground"}`}
									>
										{row.aiProcessed ? "✓" : "–"}
									</span>
								</td>
								<td className="px-3 py-2">
									{row.pendingRequests > 0 ? (
										<span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-medium text-amber-500 text-xs">
											<FlagIcon className="size-3" />
											{row.pendingRequests}
										</span>
									) : (
										<span className="text-muted-foreground text-xs">–</span>
									)}
								</td>
								<td className="max-w-[200px] px-3 py-2 text-foreground/60 text-xs">
									{row.tagline}
								</td>
								<td className="px-3 py-2 font-mono text-muted-foreground text-xs">
									{row.slug}
								</td>
								<td className="px-3 py-2 text-muted-foreground text-xs">
									{new Date(row.createdAt).toLocaleDateString()}
								</td>
								<td className="px-3 py-2">
									<RowActions
										onArchive={handleArchive}
										onDelete={handleDelete}
										onEdit={(r) => {
											setFormError(null);
											setEditEntry(r);
										}}
										onProcess={handleProcess}
										onPublish={handlePublish}
										onViewRequests={(r) => setRequestsEntry(r)}
										row={row}
									/>
								</td>
							</tr>
						))}
						{filtered.length === 0 && (
							<tr>
								<td
									className="px-3 py-8 text-center text-foreground/30 text-sm"
									colSpan={12}
								>
									No entries found.
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			{/* Create dialog */}
			{createOpen && (
				<div
					aria-label="New entry"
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
					<div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-foreground/10 bg-background p-6 shadow-xl">
						<h2 className="mb-4 font-semibold text-lg">New entry</h2>
						<EntryForm
							error={formError}
							initial={EMPTY_FORM}
							key={String(createOpen)}
							onCancel={() => {
								setCreateOpen(false);
								setFormError(null);
							}}
							onSubmit={handleCreate}
							saving={saving}
							submitLabel="Create entry"
						/>
					</div>
				</div>
			)}

			{/* Edit dialog */}
			{editEntry && (
				<div
					aria-label={`Edit entry: ${editEntry.name}`}
					aria-modal="true"
					className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
					role="dialog"
				>
					<button
						aria-label="Close dialog"
						className="absolute inset-0 cursor-default"
						onClick={() => {
							setEditEntry(null);
							setFormError(null);
						}}
						type="button"
					/>
					<div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-foreground/10 bg-background p-6 shadow-xl">
						<h2 className="mb-4 font-semibold text-lg">
							Edit: {editEntry.name}
						</h2>
						<EntryForm
							error={formError}
							initial={entryToFormValues(editEntry)}
							key={editEntry._id}
							onCancel={() => {
								setEditEntry(null);
								setFormError(null);
							}}
							onSubmit={(values) => handleUpdate(editEntry._id, values)}
							saving={saving}
							submitLabel="Save changes"
						/>
					</div>
				</div>
			)}

			{/* Update requests dialog */}
			{requestsEntry && (
				<UpdateRequestsDialog
					entryId={requestsEntry._id}
					entryName={requestsEntry.name}
					onClose={() => setRequestsEntry(null)}
					onResolved={() => {
						patchData((prev) =>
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
							Permanently delete{" "}
							<strong>&ldquo;{pendingDelete.name}&rdquo;</strong>?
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
							Permanently delete <strong>{selectedIds.size}</strong>{" "}
							{selectedIds.size === 1 ? "entry" : "entries"}?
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
