import { createFileRoute, useRouter } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { ToggleGroup, ToggleGroupItem } from "@updatenight/ui/components/toggle-group";
import {
	Card,
	CardAction,
	CardContent,
	CardFooter,
	CardHeader,
	CardTitle,
	CardDescription,
} from "@updatenight/ui/components/card";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import { Input } from "@updatenight/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { useState } from "react";

const PAGE_SIZE = 20;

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
	bodyOverview: string;
	bodyUseCases: string;
	bodyKeyFeatures: string;
	bodyLimitations: string;
	bodyGettingStarted: string;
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
	ogImage?: string;
	screenshots?: string[];
	body?: {
		overview?: string;
		useCases?: string;
		keyFeatures?: string[];
		limitations?: string;
		gettingStarted?: string;
	} | null;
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
	bodyOverview: "",
	bodyUseCases: "",
	bodyKeyFeatures: "",
	bodyLimitations: "",
	bodyGettingStarted: "",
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
				ogImage: e.ogImage,
				screenshots: (e.screenshots ?? []) as string[],
				body: e.body ?? null,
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
				body: (data.bodyOverview || data.bodyUseCases || data.bodyKeyFeatures || data.bodyLimitations || data.bodyGettingStarted) ? {
					overview: data.bodyOverview.trim() || undefined,
					useCases: data.bodyUseCases.trim() || undefined,
					keyFeatures: data.bodyKeyFeatures ? data.bodyKeyFeatures.split("\n").map((s) => s.trim()).filter(Boolean) : [],
					limitations: data.bodyLimitations.trim() || undefined,
					gettingStarted: data.bodyGettingStarted.trim() || undefined,
				} : undefined,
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
			if (rest.bodyOverview !== undefined || rest.bodyUseCases !== undefined || rest.bodyKeyFeatures !== undefined || rest.bodyLimitations !== undefined || rest.bodyGettingStarted !== undefined) {
				patch.body = {
					overview: rest.bodyOverview?.trim() || undefined,
					useCases: rest.bodyUseCases?.trim() || undefined,
					keyFeatures: rest.bodyKeyFeatures ? rest.bodyKeyFeatures.split("\n").map((s) => s.trim()).filter(Boolean) : [],
					limitations: rest.bodyLimitations?.trim() || undefined,
					gettingStarted: rest.bodyGettingStarted?.trim() || undefined,
				};
			}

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

const publishEntry = createServerFn({ method: "POST" })
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();
			await Entry.findByIdAndUpdate(data.id, {
				$set: { status: "published", publishedAt: new Date() },
			});
			return { ok: true };
		} catch (err) {
			const message =
				err instanceof Error ? err.message : "Unknown error publishing entry";
			return { ok: false, error: message };
		}
	});

const bulkPublishEntries = createServerFn({ method: "POST" })
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();
			await Entry.updateMany(
				{ _id: { $in: data.ids } },
				{ $set: { status: "published", publishedAt: new Date() } },
			);
			return { ok: true };
		} catch (err) {
			const message = err instanceof Error ? err.message : "Bulk publish failed";
			return { ok: false, error: message };
		}
	});

const bulkArchiveEntries = createServerFn({ method: "POST" })
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();
			await Entry.updateMany(
				{ _id: { $in: data.ids } },
				{ $set: { status: "archived" } },
			);
			return { ok: true };
		} catch (err) {
			const message = err instanceof Error ? err.message : "Bulk archive failed";
			return { ok: false, error: message };
		}
	});

const hardDeleteEntry = createServerFn({ method: "POST" })
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry, Save, Sponsorship, News } = await import(
				"@updatenight/db"
			);
			await connectMongo();
			const entry = await Entry.findById(data.id);
			if (!entry) return { ok: false, error: "Not found" };
			await Promise.all([
				Entry.findByIdAndDelete(data.id),
				Save.deleteMany({ entryId: data.id }),
				Sponsorship.deleteMany({ entryId: data.id }),
				News.updateMany({ entries: data.id }, { $pull: { entries: data.id } }),
			]);
			return { ok: true };
		} catch (err) {
			const message =
				err instanceof Error ? err.message : "Unknown error deleting entry";
			return { ok: false, error: message };
		}
	});

const bulkHardDeleteEntries = createServerFn({ method: "POST" })
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry, Save, Sponsorship, News } = await import(
				"@updatenight/db"
			);
			await connectMongo();
			await Promise.all([
				Entry.deleteMany({ _id: { $in: data.ids } }),
				Save.deleteMany({ entryId: { $in: data.ids } }),
				Sponsorship.deleteMany({ entryId: { $in: data.ids } }),
				News.updateMany(
					{ entries: { $in: data.ids } },
					{ $pull: { entries: { $in: data.ids } } },
				),
			]);
			return { ok: true };
		} catch (err) {
			const message = err instanceof Error ? err.message : "Bulk delete failed";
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
	const [autoSlug, setAutoSlug] = useState(!initial.slug);

	function set<K extends keyof EntryInput>(key: K, value: EntryInput[K]) {
		setForm((prev) => ({ ...prev, [key]: value }));
	}

	async function handleSubmit(e: React.FormEvent) {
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
					<label className="text-foreground/50 text-xs" htmlFor="f-kind">Kind</label>
					<NativeSelect className="w-full" id="f-kind" onChange={(e) => set("kind", e.target.value as EntryInput["kind"])} value={form.kind}>
						<NativeSelectOption value="tool">tool</NativeSelectOption>
						<NativeSelectOption value="skill">skill</NativeSelectOption>
						<NativeSelectOption value="mcp">mcp</NativeSelectOption>
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-status">Status</label>
					<NativeSelect className="w-full" id="f-status" onChange={(e) => set("status", e.target.value as EntryInput["status"])} value={form.status}>
						<NativeSelectOption value="draft">draft</NativeSelectOption>
						<NativeSelectOption value="published">published</NativeSelectOption>
						<NativeSelectOption value="archived">archived</NativeSelectOption>
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-pricing">Pricing</label>
					<NativeSelect className="w-full" id="f-pricing" onChange={(e) => set("pricing", e.target.value as EntryInput["pricing"])} value={form.pricing}>
						<NativeSelectOption value="free">free</NativeSelectOption>
						<NativeSelectOption value="freemium">freemium</NativeSelectOption>
						<NativeSelectOption value="paid">paid</NativeSelectOption>
						<NativeSelectOption value="open-source">open-source</NativeSelectOption>
						<NativeSelectOption value="unknown">unknown</NativeSelectOption>
					</NativeSelect>
				</div>
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-name">Name <span className="text-red-400">*</span></label>
					<Input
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
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-slug">Slug <span className="text-red-400">*</span></label>
					<Input
						id="f-slug"
						onChange={(e) => { setAutoSlug(false); set("slug", e.target.value); }}
						placeholder="auto-generated from name"
						type="text"
						value={form.slug}
					/>
				</div>
			</div>

			<div className="flex flex-col gap-1">
				<label className="text-foreground/50 text-xs" htmlFor="f-tagline">Tagline <span className="text-red-400">*</span></label>
				<Input id="f-tagline" onChange={(e) => set("tagline", e.target.value)} required type="text" value={form.tagline} />
			</div>

			<div className="flex flex-col gap-1">
				<label className="text-foreground/50 text-xs" htmlFor="f-description">Description</label>
				<Textarea className="resize-y" id="f-description" onChange={(e) => set("description", e.target.value)} rows={3} value={form.description} />
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-homepageUrl">Homepage URL <span className="text-red-400">*</span></label>
					<Input id="f-homepageUrl" onChange={(e) => set("homepageUrl", e.target.value)} required type="url" value={form.homepageUrl} />
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-repoUrl">Repo URL</label>
					<Input id="f-repoUrl" onChange={(e) => set("repoUrl", e.target.value)} type="url" value={form.repoUrl} />
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-docsUrl">Docs URL</label>
					<Input id="f-docsUrl" onChange={(e) => set("docsUrl", e.target.value)} type="url" value={form.docsUrl} />
				</div>
			</div>

			<div className="flex flex-col gap-1">
				<label className="text-foreground/50 text-xs" htmlFor="f-installSnippet">Install snippet</label>
				<Textarea className="resize-y font-mono" id="f-installSnippet" onChange={(e) => set("installSnippet", e.target.value)} rows={2} value={form.installSnippet} />
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-categories">
						Categories <span className="text-foreground/30">(comma-separated)</span>
					</label>
					<Input id="f-categories" onChange={(e) => set("categories", e.target.value)} placeholder="ai, productivity, dev-tools" type="text" value={form.categories} />
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-tags">
						Tags <span className="text-foreground/30">(comma-separated)</span>
					</label>
					<Input id="f-tags" onChange={(e) => set("tags", e.target.value)} placeholder="open-source, cli" type="text" value={form.tags} />
				</div>
			</div>

			<div className="flex items-center gap-2">
				<input
					checked={form.featured}
					className="h-3.5 w-3.5 accent-[#F5C518]"
					id="f-featured"
					onChange={(e) => set("featured", e.target.checked)}
					type="checkbox"
				/>
				<label className="cursor-pointer text-sm text-foreground/70" htmlFor="f-featured">Featured</label>
			</div>

			<details className="group rounded border border-foreground/10">
				<summary className="cursor-pointer select-none px-3 py-2 text-foreground/50 text-xs font-medium hover:text-foreground/70">
					Body (detailed write-up)
				</summary>
				<div className="space-y-4 border-t border-foreground/10 p-3">
					<div className="flex flex-col gap-1">
						<label className="text-foreground/50 text-xs" htmlFor="f-bodyOverview">Overview</label>
						<Textarea className="resize-y" id="f-bodyOverview" onChange={(e) => set("bodyOverview", e.target.value)} placeholder="3-5 sentence factual explanation of the tool..." rows={3} value={form.bodyOverview} />
					</div>
					<div className="flex flex-col gap-1">
						<label className="text-foreground/50 text-xs" htmlFor="f-bodyUseCases">Use Cases</label>
						<Textarea className="resize-y" id="f-bodyUseCases" onChange={(e) => set("bodyUseCases", e.target.value)} placeholder="Who uses it and when..." rows={2} value={form.bodyUseCases} />
					</div>
					<div className="flex flex-col gap-1">
						<label className="text-foreground/50 text-xs" htmlFor="f-bodyKeyFeatures">
							Key Features <span className="text-foreground/30">(one per line)</span>
						</label>
						<Textarea className="resize-y" id="f-bodyKeyFeatures" onChange={(e) => set("bodyKeyFeatures", e.target.value)} placeholder={"Supports streaming responses\nBuilt-in retry logic\nOpenAI-compatible API"} rows={4} value={form.bodyKeyFeatures} />
					</div>
					<div className="flex flex-col gap-1">
						<label className="text-foreground/50 text-xs" htmlFor="f-bodyLimitations">Limitations</label>
						<Textarea className="resize-y" id="f-bodyLimitations" onChange={(e) => set("bodyLimitations", e.target.value)} placeholder="Known constraints or gotchas..." rows={2} value={form.bodyLimitations} />
					</div>
					<div className="flex flex-col gap-1">
						<label className="text-foreground/50 text-xs" htmlFor="f-bodyGettingStarted">Getting Started</label>
						<Textarea className="resize-y" id="f-bodyGettingStarted" onChange={(e) => set("bodyGettingStarted", e.target.value)} placeholder="First steps beyond installation..." rows={2} value={form.bodyGettingStarted} />
					</div>
				</div>
			</details>

			<div className="flex gap-2 pt-1">
				<Button disabled={saving} size="sm" type="submit">
					{saving ? "Saving…" : submitLabel}
				</Button>
				<Button onClick={onCancel} size="sm" type="button" variant="ghost">Cancel</Button>
			</div>
		</form>
	);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function AdminEntries() {
	const entries = Route.useLoaderData();
	const router = useRouter();

	const [filter, setFilter] = useState<string>("all");
	const [page, setPage] = useState(1);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [createOpen, setCreateOpen] = useState(false);
	const [editEntry, setEditEntry] = useState<EntryRow | null>(null);
	const [saving, setSaving] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	const [archivingId, setArchivingId] = useState<string | null>(null);
	const [publishingId, setPublishingId] = useState<string | null>(null);
	const [deletingId, setDeletingId] = useState<string | null>(null);
	const [bulkBusy, setBulkBusy] = useState(false);

	const filtered = filter === "all" ? entries : entries.filter((e) => e.status === filter);
	const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
	const safePage = Math.min(page, totalPages);
	const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

	const pageIds = paginated.map((e) => e._id);
	const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
	const someSelected = selected.size > 0;

	function changeFilter(f: string) {
		setFilter(f);
		setPage(1);
		setSelected(new Set());
	}

	function toggleAll() {
		if (allPageSelected) {
			setSelected((prev) => {
				const next = new Set(prev);
				for (const id of pageIds) next.delete(id);
				return next;
			});
		} else {
			setSelected((prev) => new Set([...prev, ...pageIds]));
		}
	}

	function toggleOne(id: string) {
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}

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
			setEditEntry(null);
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

	async function handlePublish(id: string) {
		setPublishingId(id);
		try {
			await publishEntry({ data: { id } });
			await router.invalidate();
		} finally {
			setPublishingId(null);
		}
	}

	async function handleHardDelete(id: string, name: string) {
		if (
			!window.confirm(
				`Permanently delete "${name}"?\n\nThis will also remove all library saves and sponsorships for this entry. This cannot be undone.`,
			)
		) {
			return;
		}
		setDeletingId(id);
		try {
			await hardDeleteEntry({ data: { id } });
			await router.invalidate();
		} finally {
			setDeletingId(null);
		}
	}

	async function handleBulkAction(action: "publish" | "archive" | "hardDelete") {
		if (action === "hardDelete") {
			if (
				!window.confirm(
					`Permanently delete ${selected.size} entr${selected.size === 1 ? "y" : "ies"}?\n\nAll library saves and sponsorships for these entries will also be removed. This cannot be undone.`,
				)
			) {
				return;
			}
		}
		const ids = [...selected];
		setBulkBusy(true);
		try {
			if (action === "publish") {
				await bulkPublishEntries({ data: { ids } });
			} else if (action === "archive") {
				await bulkArchiveEntries({ data: { ids } });
			} else {
				await bulkHardDeleteEntries({ data: { ids } });
			}
			setSelected(new Set());
			await router.invalidate();
		} finally {
			setBulkBusy(false);
		}
	}

	return (
		<div className={`max-w-3xl${someSelected ? " pb-20" : ""}`}>
			{/* Header */}
			<div className="mb-6 flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Entries</h1>
				<div className="flex items-center gap-2">
					<ToggleGroup
						onValueChange={(values) => changeFilter(values[0] ?? "all")}
						value={[filter]}
					>
						{["all", "draft", "published", "archived"].map((s) => (
							<ToggleGroupItem key={s} value={s} size="sm">{s}</ToggleGroupItem>
						))}
					</ToggleGroup>
					<Button
						onClick={() => { setFormError(null); setCreateOpen(true); }}
						size="sm"
						type="button"
					>
						+ New entry
					</Button>
				</div>
			</div>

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

			{/* Select-all row + count */}
			{filtered.length > 0 && (
				<div className="mb-2 flex items-center gap-3 px-1">
					<input
						aria-label="Select all on this page"
						checked={allPageSelected}
						className="h-3.5 w-3.5 shrink-0 accent-primary"
						onChange={toggleAll}
						type="checkbox"
					/>
					<span className="text-foreground/40 text-xs">
						{filtered.length} entr{filtered.length === 1 ? "y" : "ies"}
						{someSelected && ` · ${selected.size} selected`}
					</span>
				</div>
			)}

			{/* Fixed bulk toolbar */}
			{someSelected && (
				<div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2">
					<div className="flex items-center gap-3 rounded-full border border-foreground/10 bg-background px-4 py-2 shadow-lg">
						<span className="font-medium text-foreground text-sm">{selected.size} selected</span>
						<Button onClick={() => setSelected(new Set())} size="sm" type="button" variant="ghost">
							Deselect all
						</Button>
						<div className="flex gap-2">
							<Button disabled={bulkBusy} onClick={() => handleBulkAction("publish")} size="sm" type="button">
								{bulkBusy ? "…" : "Publish"}
							</Button>
							<Button disabled={bulkBusy} onClick={() => handleBulkAction("archive")} size="sm" type="button" variant="outline">
								{bulkBusy ? "…" : "Archive"}
							</Button>
							<Button disabled={bulkBusy} onClick={() => handleBulkAction("hardDelete")} size="sm" type="button" variant="destructive">
								{bulkBusy ? "…" : "Delete"}
							</Button>
						</div>
					</div>
				</div>
			)}

			{/* Entry list */}
			<div className="space-y-3">
				{paginated.map((entry) => (
					<Card key={entry._id} size="sm" className="ring-0 shadow-none bg-foreground/[0.03] overflow-hidden">
						{(entry.ogImage || (entry.screenshots && entry.screenshots.length > 0)) && (
							<div className="relative overflow-hidden rounded-t-md aspect-video group/img">
								<img
									alt={entry.name}
									className={`absolute inset-0 h-full w-full object-cover${entry.ogImage && entry.screenshots?.[0] ? " transition-opacity duration-300 group-hover/img:opacity-0" : ""}`}
									src={entry.ogImage ?? entry.screenshots?.[0]}
								/>
								{entry.ogImage && entry.screenshots?.[0] && (
									<img
										alt={`${entry.name} screenshot`}
										className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover/img:opacity-100"
										src={entry.screenshots[0]}
									/>
								)}
							</div>
						)}
						<CardHeader>
							<CardTitle className="flex items-center gap-2 text-sm">
								<input
									aria-label={`Select ${entry.name}`}
									checked={selected.has(entry._id)}
									className="h-3.5 w-3.5 shrink-0 accent-primary"
									onChange={() => toggleOne(entry._id)}
									type="checkbox"
								/>
								{entry.name}
								{entry.featured && <span className="text-[#F5C518] text-xs">★</span>}
							</CardTitle>
							<CardDescription className="font-mono text-xs pl-[22px]">
								{entry.slug}
							</CardDescription>
							<CardAction>
								<div className="flex items-center gap-1.5">
									<Badge variant="outline" className="text-xs capitalize">{entry.kind}</Badge>
									<Badge
										className={
											entry.status === "published"
												? "border-transparent bg-emerald-500/15 text-emerald-400"
												: entry.status === "archived"
													? "border-transparent bg-foreground/10 text-foreground/50"
													: undefined
										}
										variant="outline"
									>
										{entry.status}
									</Badge>
								</div>
							</CardAction>
						</CardHeader>
						{(entry.tagline || entry.pricing !== "unknown" || entry.categories.length > 0) && (
							<CardContent className="space-y-2">
								{entry.tagline && (
									<p className="text-foreground/60 text-xs leading-relaxed">{entry.tagline}</p>
								)}
								<div className="flex flex-wrap gap-1">
									{entry.pricing !== "unknown" && (
										<Badge variant="secondary" className="text-xs">{entry.pricing}</Badge>
									)}
									{entry.categories.map((c) => (
										<Badge key={c} variant="outline" className="text-xs text-foreground/50">{c}</Badge>
									))}
								</div>
							</CardContent>
						)}
						<CardFooter className="gap-2 border-t border-foreground/5 pt-3">
							<Button
								onClick={() => { setFormError(null); setEditEntry(entry); }}
								size="sm"
								type="button"
								variant="ghost"
							>
								Edit
							</Button>
							{entry.status === "draft" && (
								<Button
									disabled={publishingId === entry._id}
									onClick={() => handlePublish(entry._id)}
									size="sm"
									type="button"
								>
									{publishingId === entry._id ? "…" : "Publish"}
								</Button>
							)}
							{entry.status !== "archived" && (
								<Button
									disabled={archivingId === entry._id}
									onClick={() => handleArchive(entry._id)}
									size="sm"
									type="button"
									variant="destructive"
								>
									{archivingId === entry._id ? "…" : "Archive"}
								</Button>
							)}
							<Button
								className="ml-auto"
								disabled={deletingId === entry._id}
								onClick={() => handleHardDelete(entry._id, entry.name)}
								size="sm"
								type="button"
								variant="destructive"
							>
								{deletingId === entry._id ? "…" : "Delete"}
							</Button>
						</CardFooter>
					</Card>
				))}
				{filtered.length === 0 && (
					<div className="py-8 text-center text-sm text-foreground/40">No entries.</div>
				)}
			</div>

			{/* Pagination */}
			{totalPages > 1 && (
				<div className="mt-4 flex items-center justify-between">
					<span className="text-foreground/40 text-xs">
						Page {safePage} of {totalPages} · {filtered.length} total
					</span>
					<div className="flex items-center gap-1">
						<Button disabled={safePage === 1} onClick={() => setPage(1)} size="sm" variant="ghost">«</Button>
						<Button disabled={safePage === 1} onClick={() => setPage((p) => p - 1)} size="sm" variant="ghost">‹ Prev</Button>
						<Button disabled={safePage === totalPages} onClick={() => setPage((p) => p + 1)} size="sm" variant="ghost">Next ›</Button>
						<Button disabled={safePage === totalPages} onClick={() => setPage(totalPages)} size="sm" variant="ghost">»</Button>
					</div>
				</div>
			)}
		</div>
	);
}
