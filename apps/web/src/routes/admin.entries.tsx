import { createFileRoute, useRouter } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface EntryInput {
	kind: "tool" | "skill" | "mcp";
	name: string;
	slug: string;
	tagline: string;
	description: string;
	homepageUrl: string;
	repoUrl: string;
	docsUrl: string;
	installSnippet: string;
	categories: string;
	tags: string;
	pricing: "free" | "freemium" | "paid" | "open-source" | "unknown";
	featured: boolean;
	status: "draft" | "published" | "archived";
}

interface EntryRow {
	_id: string;
	kind: string;
	slug: string;
	name: string;
	tagline: string;
	description: string;
	homepageUrl: string;
	repoUrl: string;
	docsUrl: string;
	installSnippet: string;
	categories: string[];
	tags: string[];
	pricing: string;
	featured: boolean;
	status: string;
	createdAt: string;
	publishedAt: string | undefined;
}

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
};

// ---------------------------------------------------------------------------
// Server functions
// ---------------------------------------------------------------------------

const fetchAdminEntries = createServerFn({ method: "GET" })
	.inputValidator((data: { status?: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();
			const filter = data.status ? { status: data.status } : {};
			const rawEntries = await Entry.find(filter)
				.sort({ createdAt: -1 })
				.limit(200)
				.lean();
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			return (rawEntries as any[]).map((e) => ({
				_id: e._id.toString(),
				kind: e.kind,
				slug: e.slug,
				name: e.name,
				tagline: e.tagline ?? "",
				description: e.description ?? "",
				homepageUrl: e.homepageUrl ?? "",
				repoUrl: e.repoUrl ?? "",
				docsUrl: e.docsUrl ?? "",
				installSnippet: e.installSnippet ?? "",
				categories: e.categories ?? [],
				tags: e.tags ?? [],
				pricing: e.pricing ?? "unknown",
				featured: e.featured ?? false,
				status: e.status,
				createdAt: e.createdAt.toISOString(),
				publishedAt: e.publishedAt?.toISOString(),
			})) as EntryRow[];
		} catch {
			return [] as EntryRow[];
		}
	});

const createEntry = createServerFn({ method: "POST" })
	.inputValidator((data: EntryInput) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();
			const slug = data.slug.trim() || slugify(data.name);
			const entry = await Entry.create({
				kind: data.kind,
				name: data.name.trim(),
				slug,
				tagline: data.tagline.trim(),
				description: data.description.trim(),
				homepageUrl: data.homepageUrl.trim(),
				repoUrl: data.repoUrl.trim() || undefined,
				docsUrl: data.docsUrl.trim() || undefined,
				installSnippet: data.installSnippet.trim() || undefined,
				categories: data.categories
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean),
				tags: data.tags
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean),
				pricing: data.pricing,
				featured: data.featured,
				status: data.status,
			});
			return { ok: true, id: entry._id.toString() };
		} catch (err) {
			const message =
				err instanceof Error ? err.message : "Unknown error creating entry";
			return { ok: false, error: message };
		}
	});

const updateEntry = createServerFn({ method: "POST" })
	.inputValidator((data: { id: string } & Partial<EntryInput>) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();
			const { id, ...rest } = data;
			const patch: Record<string, unknown> = {};
			if (rest.kind !== undefined) patch.kind = rest.kind;
			if (rest.name !== undefined) patch.name = rest.name.trim();
			if (rest.slug !== undefined)
				patch.slug = rest.slug.trim() || slugify(rest.name ?? "");
			if (rest.tagline !== undefined) patch.tagline = rest.tagline.trim();
			if (rest.description !== undefined)
				patch.description = rest.description.trim();
			if (rest.homepageUrl !== undefined)
				patch.homepageUrl = rest.homepageUrl.trim();
			if (rest.repoUrl !== undefined)
				patch.repoUrl = rest.repoUrl.trim() || undefined;
			if (rest.docsUrl !== undefined)
				patch.docsUrl = rest.docsUrl.trim() || undefined;
			if (rest.installSnippet !== undefined)
				patch.installSnippet = rest.installSnippet.trim() || undefined;
			if (rest.categories !== undefined)
				patch.categories = rest.categories
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean);
			if (rest.tags !== undefined)
				patch.tags = rest.tags
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean);
			if (rest.pricing !== undefined) patch.pricing = rest.pricing;
			if (rest.featured !== undefined) patch.featured = rest.featured;
			if (rest.status !== undefined) patch.status = rest.status;

			await Entry.findByIdAndUpdate(id, { $set: patch });
			return { ok: true };
		} catch (err) {
			const message =
				err instanceof Error ? err.message : "Unknown error updating entry";
			return { ok: false, error: message };
		}
	});

const archiveEntry = createServerFn({ method: "POST" })
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();
			await Entry.findByIdAndUpdate(data.id, { $set: { status: "archived" } });
			return { ok: true };
		} catch (err) {
			const message =
				err instanceof Error ? err.message : "Unknown error archiving entry";
			return { ok: false, error: message };
		}
	});

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute("/admin/entries")({
	loader: () => fetchAdminEntries({ data: {} }),
	component: AdminEntries,
});

// ---------------------------------------------------------------------------
// Shared input styles
// ---------------------------------------------------------------------------

const INPUT =
	"w-full rounded bg-foreground/8 px-3 py-1.5 text-sm text-foreground border border-foreground/15 focus:outline-none focus:border-[#F5C518]/50";
const SELECT = `${INPUT} bg-foreground/8`;

// ---------------------------------------------------------------------------
// EntryForm — used for both create and edit
// ---------------------------------------------------------------------------

interface EntryFormProps {
	initial: EntryInput;
	submitLabel: string;
	onSubmit: (values: EntryInput) => Promise<void>;
	onCancel: () => void;
	error: string | null;
	saving: boolean;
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
	// Track whether slug should auto-follow the name (true when slug hasn't been manually edited)
	const [autoSlug, setAutoSlug] = useState(!initial.slug);

	function set<K extends keyof EntryInput>(key: K, value: EntryInput[K]) {
		setForm((prev) => ({ ...prev, [key]: value }));
	}

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		await onSubmit(form);
	}

	return (
		<form
			className="rounded-lg border border-foreground/10 bg-foreground/5 p-5 space-y-4"
			onSubmit={handleSubmit}
		>
			{error && (
				<div className="rounded bg-red-500/10 px-3 py-2 text-red-400 text-sm">
					{error}
				</div>
			)}

			<div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
				{/* kind */}
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-kind">
						Kind
					</label>
					<select
						className={SELECT}
						id="f-kind"
						onChange={(e) =>
							set("kind", e.target.value as EntryInput["kind"])
						}
						value={form.kind}
					>
						<option value="tool">tool</option>
						<option value="skill">skill</option>
						<option value="mcp">mcp</option>
					</select>
				</div>

				{/* status */}
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-status">
						Status
					</label>
					<select
						className={SELECT}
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

				{/* pricing */}
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-pricing">
						Pricing
					</label>
					<select
						className={SELECT}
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
				{/* name */}
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-name">
						Name <span className="text-red-400">*</span>
					</label>
					<input
						className={INPUT}
						id="f-name"
						onChange={(e) => {
							const newName = e.target.value;
							set("name", newName);
							if (autoSlug) set("slug", slugify(newName));
						}}
						required
						type="text"
						value={form.name}
					/>
				</div>

				{/* slug */}
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-slug">
						Slug <span className="text-red-400">*</span>
					</label>
					<input
						className={INPUT}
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

			{/* tagline */}
			<div className="flex flex-col gap-1">
				<label className="text-foreground/50 text-xs" htmlFor="f-tagline">
					Tagline <span className="text-red-400">*</span>
				</label>
				<input
					className={INPUT}
					id="f-tagline"
					onChange={(e) => set("tagline", e.target.value)}
					required
					type="text"
					value={form.tagline}
				/>
			</div>

			{/* description */}
			<div className="flex flex-col gap-1">
				<label className="text-foreground/50 text-xs" htmlFor="f-description">
					Description
				</label>
				<textarea
					className={`${INPUT} resize-y`}
					id="f-description"
					onChange={(e) => set("description", e.target.value)}
					rows={3}
					value={form.description}
				/>
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
				{/* homepageUrl */}
				<div className="flex flex-col gap-1">
					<label
						className="text-foreground/50 text-xs"
						htmlFor="f-homepageUrl"
					>
						Homepage URL <span className="text-red-400">*</span>
					</label>
					<input
						className={INPUT}
						id="f-homepageUrl"
						onChange={(e) => set("homepageUrl", e.target.value)}
						required
						type="url"
						value={form.homepageUrl}
					/>
				</div>

				{/* repoUrl */}
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-repoUrl">
						Repo URL
					</label>
					<input
						className={INPUT}
						id="f-repoUrl"
						onChange={(e) => set("repoUrl", e.target.value)}
						type="url"
						value={form.repoUrl}
					/>
				</div>

				{/* docsUrl */}
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-docsUrl">
						Docs URL
					</label>
					<input
						className={INPUT}
						id="f-docsUrl"
						onChange={(e) => set("docsUrl", e.target.value)}
						type="url"
						value={form.docsUrl}
					/>
				</div>
			</div>

			{/* installSnippet */}
			<div className="flex flex-col gap-1">
				<label
					className="text-foreground/50 text-xs"
					htmlFor="f-installSnippet"
				>
					Install snippet
				</label>
				<textarea
					className={`${INPUT} resize-y font-mono`}
					id="f-installSnippet"
					onChange={(e) => set("installSnippet", e.target.value)}
					rows={2}
					value={form.installSnippet}
				/>
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				{/* categories */}
				<div className="flex flex-col gap-1">
					<label
						className="text-foreground/50 text-xs"
						htmlFor="f-categories"
					>
						Categories{" "}
						<span className="text-foreground/30">(comma-separated)</span>
					</label>
					<input
						className={INPUT}
						id="f-categories"
						onChange={(e) => set("categories", e.target.value)}
						placeholder="ai, productivity, dev-tools"
						type="text"
						value={form.categories}
					/>
				</div>

				{/* tags */}
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-tags">
						Tags{" "}
						<span className="text-foreground/30">(comma-separated)</span>
					</label>
					<input
						className={INPUT}
						id="f-tags"
						onChange={(e) => set("tags", e.target.value)}
						placeholder="open-source, cli"
						type="text"
						value={form.tags}
					/>
				</div>
			</div>

			{/* featured */}
			<div className="flex items-center gap-2">
				<input
					checked={form.featured}
					className="h-3.5 w-3.5 accent-[#F5C518]"
					id="f-featured"
					onChange={(e) => set("featured", e.target.checked)}
					type="checkbox"
				/>
				<label
					className="cursor-pointer text-sm text-foreground/70"
					htmlFor="f-featured"
				>
					Featured
				</label>
			</div>

			<div className="flex gap-2 pt-1">
				<button
					className="rounded bg-[#F5C518] px-4 py-1.5 font-medium text-black text-sm transition-colors hover:bg-[#F5C518]/90 disabled:opacity-50"
					disabled={saving}
					type="submit"
				>
					{saving ? "Saving…" : submitLabel}
				</button>
				<button
					className="rounded bg-foreground/8 px-4 py-1.5 text-foreground/60 text-sm transition-colors hover:text-foreground"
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
// Status badge
// ---------------------------------------------------------------------------

function statusClass(status: string) {
	if (status === "published") return "bg-emerald-500/15 text-emerald-400";
	if (status === "draft") return "bg-foreground/10 text-foreground/50";
	return "bg-red-500/15 text-red-400";
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

type PageMode =
	| { mode: "list" }
	| { mode: "create" }
	| { mode: "edit"; id: string };

function AdminEntries() {
	const entries = Route.useLoaderData();
	const router = useRouter();

	const [filter, setFilter] = useState<string>("all");
	const [pageMode, setPageMode] = useState<PageMode>({ mode: "list" });
	const [saving, setSaving] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	const [archivingId, setArchivingId] = useState<string | null>(null);

	const filtered =
		filter === "all" ? entries : entries.filter((e) => e.status === filter);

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
		};
	}

	async function handleCreate(values: EntryInput) {
		setSaving(true);
		setFormError(null);
		try {
			const result = await createEntry({ data: values });
			if (!result.ok) {
				setFormError(result.error ?? "Failed to create entry");
				return;
			}
			setPageMode({ mode: "list" });
			await router.invalidate();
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
			setPageMode({ mode: "list" });
			await router.invalidate();
		} finally {
			setSaving(false);
		}
	}

	async function handleArchive(id: string) {
		setArchivingId(id);
		try {
			await archiveEntry({ data: { id } });
			await router.invalidate();
		} finally {
			setArchivingId(null);
		}
	}

	function cancelForm() {
		setPageMode({ mode: "list" });
		setFormError(null);
	}

	return (
		<div>
			{/* Header */}
			<div className="mb-6 flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Entries</h1>
				<div className="flex items-center gap-2">
					<div className="flex gap-2">
						{["all", "draft", "published", "archived"].map((s) => (
							<button
								className={`rounded px-3 py-1.5 text-xs transition-colors ${
									filter === s
										? "bg-[#F5C518] font-medium text-black"
										: "bg-foreground/8 text-foreground/60 hover:text-foreground"
								}`}
								key={s}
								onClick={() => setFilter(s)}
								type="button"
							>
								{s}
							</button>
						))}
					</div>
					<button
						className="rounded bg-[#F5C518] px-3 py-1.5 font-medium text-black text-xs transition-colors hover:bg-[#F5C518]/90"
						onClick={() => {
							setFormError(null);
							setPageMode({ mode: "create" });
						}}
						type="button"
					>
						+ New entry
					</button>
				</div>
			</div>

			{/* Create form */}
			{pageMode.mode === "create" && (
				<div className="mb-6">
					<h2 className="mb-3 font-medium text-foreground/70 text-sm">
						New entry
					</h2>
					<EntryForm
						error={formError}
						initial={EMPTY_FORM}
						onCancel={cancelForm}
						onSubmit={handleCreate}
						saving={saving}
						submitLabel="Create entry"
					/>
				</div>
			)}

			{/* Entry list */}
			<div className="space-y-1">
				{filtered.map((entry) => {
					const isEditing =
						pageMode.mode === "edit" && pageMode.id === entry._id;

					if (isEditing) {
						return (
							<div
								className="rounded bg-foreground/5 px-4 py-4"
								key={entry._id}
							>
								<h2 className="mb-3 font-medium text-foreground/70 text-sm">
									Editing: {entry.name}
								</h2>
								<EntryForm
									error={formError}
									initial={entryToFormValues(entry)}
									onCancel={cancelForm}
									onSubmit={(values) => handleUpdate(entry._id, values)}
									saving={saving}
									submitLabel="Save changes"
								/>
							</div>
						);
					}

					return (
						<div
							className="flex items-center gap-3 rounded bg-foreground/5 px-4 py-3 transition-colors hover:bg-foreground/8"
							key={entry._id}
						>
							<span className="w-12 shrink-0 text-foreground/40 text-xs">
								{entry.kind}
							</span>
							<span className="flex-1 truncate text-sm text-foreground">
								{entry.name}
							</span>
							<span className="hidden truncate font-mono text-foreground/40 text-xs sm:block">
								{entry.slug}
							</span>
							<span
								className={`shrink-0 rounded px-2 py-0.5 text-xs ${statusClass(entry.status)}`}
							>
								{entry.status}
							</span>
							{/* Actions */}
							<div className="flex shrink-0 gap-1.5">
								<button
									className="rounded bg-foreground/8 px-2.5 py-1 text-foreground/60 text-xs transition-colors hover:bg-foreground/12 hover:text-foreground"
									onClick={() => {
										setFormError(null);
										setPageMode({ mode: "edit", id: entry._id });
									}}
									type="button"
								>
									Edit
								</button>
								{entry.status !== "archived" && (
									<button
										className="rounded bg-red-500/10 px-2.5 py-1 text-red-400 text-xs transition-colors hover:bg-red-500/20 disabled:opacity-50"
										disabled={archivingId === entry._id}
										onClick={() => handleArchive(entry._id)}
										type="button"
									>
										{archivingId === entry._id ? "…" : "Archive"}
									</button>
								)}
							</div>
						</div>
					);
				})}
				{filtered.length === 0 && (
					<div className="py-8 text-center text-sm text-foreground/40">
						No entries.
					</div>
				)}
			</div>
		</div>
	);
}
