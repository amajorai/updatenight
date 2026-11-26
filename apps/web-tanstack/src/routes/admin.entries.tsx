import { adminMiddleware } from "@/middleware/auth";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import type { ColumnDef } from "@tanstack/react-table";
import { ArchiveIcon, BotIcon, CheckCircleIcon, EditIcon, FlagIcon, TrashIcon } from "lucide-react";
import * as React from "react";
import { DataGrid } from "@/components/data-grid/data-grid";
import { getDataGridSelectColumn } from "@/components/data-grid/data-grid-select-column";
import { DataGridFilterMenu } from "@/components/data-grid/data-grid-filter-menu";
import { DataGridSortMenu } from "@/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@/components/data-grid/data-grid-view-menu";
import { useDataGrid } from "@/hooks/use-data-grid";
import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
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
import { NativeSelect, NativeSelectOption } from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { sileo } from "sileo";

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
	aiProcessed: boolean;
	pendingRequests: number;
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

interface UpdateRequestRow {
	_id: string;
	reasons: string[];
	comment?: string;
	status: string;
	createdAt: string;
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

const fetchAdminEntries = createServerFn({ method: "GET" }).middleware([adminMiddleware])
	.inputValidator((data: { status?: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry, UpdateRequest } = await import("@updatenight/db");
			await connectMongo();
			const filter = data.status ? { status: data.status } : {};
			const rawEntries = await Entry.find(filter)
				.sort({ createdAt: -1 })
				.limit(500)
				.lean();

			const entryIds = (rawEntries as any[]).map((e) => e._id);
			const requestCounts = await UpdateRequest.aggregate([
				{ $match: { entryId: { $in: entryIds }, status: "pending" } },
				{ $group: { _id: "$entryId", count: { $sum: 1 } } },
			]);
			const countMap: Record<string, number> = {};
			for (const r of requestCounts) {
				countMap[r._id.toString()] = r.count;
			}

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
				aiProcessed: e.aiProcessed ?? false,
				pendingRequests: countMap[e._id.toString()] ?? 0,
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

const createEntry = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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
			const message = err instanceof Error ? err.message : "Unknown error creating entry";
			return { ok: false, error: message };
		}
	});

const updateEntry = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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
			const message = err instanceof Error ? err.message : "Unknown error updating entry";
			return { ok: false, error: message };
		}
	});

const archiveEntry = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();
			await Entry.findByIdAndUpdate(data.id, { $set: { status: "archived" } });
			return { ok: true };
		} catch (err) {
			const message = err instanceof Error ? err.message : "Unknown error archiving entry";
			return { ok: false, error: message };
		}
	});

const publishEntry = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();
			await Entry.findByIdAndUpdate(data.id, {
				$set: { status: "published", publishedAt: new Date() },
			});
			const { processEntryById } = await import("@updatenight/ai");
			// biome-ignore lint/suspicious/noEmptyBlockStatements: intentional fire-and-forget
			processEntryById(data.id).catch(() => {});
			return { ok: true };
		} catch (err) {
			const message = err instanceof Error ? err.message : "Unknown error publishing entry";
			return { ok: false, error: message };
		}
	});

const bulkPublishEntries = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();
			await Entry.updateMany(
				{ _id: { $in: data.ids } },
				{ $set: { status: "published", publishedAt: new Date() } },
			);
			const { processEntryById } = await import("@updatenight/ai");
			for (const id of data.ids) {
				// biome-ignore lint/suspicious/noEmptyBlockStatements: intentional fire-and-forget
				processEntryById(id).catch(() => {});
			}
			return { ok: true };
		} catch (err) {
			const message = err instanceof Error ? err.message : "Bulk publish failed";
			return { ok: false, error: message };
		}
	});

const bulkArchiveEntries = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

const hardDeleteEntry = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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
			const message = err instanceof Error ? err.message : "Unknown error deleting entry";
			return { ok: false, error: message };
		}
	});

const bulkHardDeleteEntries = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

const processEntryFn = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { processEntryById } = await import("@updatenight/ai");
			return processEntryById(data.id);
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Process failed" };
		}
	});

const bulkProcessEntriesFn = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		try {
			const { processEntryById } = await import("@updatenight/ai");
			await Promise.allSettled(data.ids.map((id) => processEntryById(id)));
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Bulk process failed" };
		}
	});

const fetchEntryUpdateRequests = createServerFn({ method: "GET" }).middleware([adminMiddleware])
	.inputValidator((data: { entryId: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, UpdateRequest } = await import("@updatenight/db");
			await connectMongo();
			const requests = await UpdateRequest.find({ entryId: data.entryId })
				.sort({ createdAt: -1 })
				.lean();
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			return (requests as any[]).map((r) => ({
				_id: r._id.toString(),
				reasons: r.reasons ?? [],
				comment: r.comment ?? "",
				status: r.status,
				createdAt: r.createdAt.toISOString(),
			})) as UpdateRequestRow[];
		} catch {
			return [] as UpdateRequestRow[];
		}
	});

const resolveUpdateRequest = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string; status: "resolved" | "dismissed" }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, UpdateRequest } = await import("@updatenight/db");
			await connectMongo();
			await UpdateRequest.findByIdAndUpdate(data.id, { $set: { status: data.status } });
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Failed to update request" };
		}
	});

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute("/admin/entries")({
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
	const [form, setForm] = React.useState<EntryInput>(initial);
	const [autoSlug, setAutoSlug] = React.useState(!initial.slug);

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
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-kind">Kind</Label>
					<NativeSelect className="w-full" id="f-kind" onChange={(e) => set("kind", e.target.value as EntryInput["kind"])} value={form.kind}>
						<NativeSelectOption value="tool">tool</NativeSelectOption>
						<NativeSelectOption value="skill">skill</NativeSelectOption>
						<NativeSelectOption value="mcp">mcp</NativeSelectOption>
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-status">Status</Label>
					<NativeSelect className="w-full" id="f-status" onChange={(e) => set("status", e.target.value as EntryInput["status"])} value={form.status}>
						<NativeSelectOption value="draft">draft</NativeSelectOption>
						<NativeSelectOption value="published">published</NativeSelectOption>
						<NativeSelectOption value="archived">archived</NativeSelectOption>
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-pricing">Pricing</Label>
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
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-name">Name <span className="text-red-400">*</span></Label>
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
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-slug">Slug <span className="text-red-400">*</span></Label>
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
				<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-tagline">Tagline <span className="text-red-400">*</span></Label>
				<Input id="f-tagline" onChange={(e) => set("tagline", e.target.value)} required type="text" value={form.tagline} />
			</div>

			<div className="flex flex-col gap-1">
				<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-description">Description</Label>
				<Textarea className="resize-y" id="f-description" onChange={(e) => set("description", e.target.value)} rows={3} value={form.description} />
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-homepageUrl">Homepage URL <span className="text-red-400">*</span></Label>
					<Input id="f-homepageUrl" onChange={(e) => set("homepageUrl", e.target.value)} required type="url" value={form.homepageUrl} />
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-repoUrl">Repo URL</Label>
					<Input id="f-repoUrl" onChange={(e) => set("repoUrl", e.target.value)} type="url" value={form.repoUrl} />
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-docsUrl">Docs URL</Label>
					<Input id="f-docsUrl" onChange={(e) => set("docsUrl", e.target.value)} type="url" value={form.docsUrl} />
				</div>
			</div>

			<div className="flex flex-col gap-1">
				<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-installSnippet">Install snippet</Label>
				<Textarea className="resize-y font-mono" id="f-installSnippet" onChange={(e) => set("installSnippet", e.target.value)} rows={2} value={form.installSnippet} />
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-categories">
						Categories <span className="text-foreground/30">(comma-separated)</span>
					</Label>
					<Input id="f-categories" onChange={(e) => set("categories", e.target.value)} placeholder="ai, productivity, dev-tools" type="text" value={form.categories} />
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-tags">
						Tags <span className="text-foreground/30">(comma-separated)</span>
					</Label>
					<Input id="f-tags" onChange={(e) => set("tags", e.target.value)} placeholder="open-source, cli" type="text" value={form.tags} />
				</div>
			</div>

			<div className="flex items-center gap-2">
				<Checkbox
					checked={form.featured}
					id="f-featured"
					onCheckedChange={(checked) => set("featured", Boolean(checked))}
				/>
				<Label className="cursor-pointer text-sm text-foreground/70 font-normal" htmlFor="f-featured">Featured</Label>
			</div>

			<details className="group rounded border border-foreground/10">
				<summary className="cursor-pointer select-none px-3 py-2 text-foreground/50 text-xs font-medium hover:text-foreground/70">
					Body (detailed write-up)
				</summary>
				<div className="space-y-4 border-t border-foreground/10 p-3">
					<div className="flex flex-col gap-1">
						<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-bodyOverview">Overview</Label>
						<Textarea className="resize-y" id="f-bodyOverview" onChange={(e) => set("bodyOverview", e.target.value)} placeholder="3-5 sentence factual explanation of the tool..." rows={3} value={form.bodyOverview} />
					</div>
					<div className="flex flex-col gap-1">
						<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-bodyUseCases">Use Cases</Label>
						<Textarea className="resize-y" id="f-bodyUseCases" onChange={(e) => set("bodyUseCases", e.target.value)} placeholder="Who uses it and when..." rows={2} value={form.bodyUseCases} />
					</div>
					<div className="flex flex-col gap-1">
						<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-bodyKeyFeatures">
							Key Features <span className="text-foreground/30">(one per line)</span>
						</Label>
						<Textarea className="resize-y" id="f-bodyKeyFeatures" onChange={(e) => set("bodyKeyFeatures", e.target.value)} placeholder={"Supports streaming responses\nBuilt-in retry logic\nOpenAI-compatible API"} rows={4} value={form.bodyKeyFeatures} />
					</div>
					<div className="flex flex-col gap-1">
						<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-bodyLimitations">Limitations</Label>
						<Textarea className="resize-y" id="f-bodyLimitations" onChange={(e) => set("bodyLimitations", e.target.value)} placeholder="Known constraints or gotchas..." rows={2} value={form.bodyLimitations} />
					</div>
					<div className="flex flex-col gap-1">
						<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-bodyGettingStarted">Getting Started</Label>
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
// Columns
// ---------------------------------------------------------------------------

const ENTRY_COLUMNS: ColumnDef<EntryRow>[] = [
	getDataGridSelectColumn<EntryRow>(),
	{
		accessorKey: "name",
		header: "Name",
		size: 200,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "kind",
		header: "Kind",
		size: 90,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "tool", label: "Tool" },
					{ value: "skill", label: "Skill" },
					{ value: "mcp", label: "MCP" },
				],
			},
		},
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
					{ value: "archived", label: "Archived" },
				],
			},
		},
	},
	{
		accessorKey: "pricing",
		header: "Pricing",
		size: 120,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "free", label: "Free" },
					{ value: "freemium", label: "Freemium" },
					{ value: "paid", label: "Paid" },
					{ value: "open-source", label: "Open-source" },
					{ value: "unknown", label: "Unknown" },
				],
			},
		},
	},
	{
		accessorKey: "featured",
		header: "Featured",
		size: 90,
		meta: { cell: { variant: "checkbox" } },
	},
	{
		accessorKey: "aiProcessed",
		header: "AI",
		size: 70,
		cell: ({ getValue }) => {
			const v = getValue() as boolean;
			return (
				<span className={`px-2 text-xs font-medium ${v ? "text-emerald-500" : "text-muted-foreground"}`}>
					{v ? "✓" : "–"}
				</span>
			);
		},
	},
	{
		accessorKey: "pendingRequests",
		header: "Requests",
		size: 90,
		cell: ({ getValue }) => {
			const count = getValue() as number;
			if (count === 0) return <span className="px-2 text-xs text-muted-foreground">–</span>;
			return (
				<span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-500">
					<FlagIcon className="size-3" />
					{count}
				</span>
			);
		},
	},
	{
		accessorKey: "tagline",
		header: "Tagline",
		size: 280,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "slug",
		header: "Slug",
		size: 160,
		cell: ({ getValue }) => (
			<span className="px-2 font-mono text-xs text-muted-foreground">{getValue() as string}</span>
		),
	},
	{
		accessorKey: "createdAt",
		header: "Created",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-xs text-muted-foreground">
				{formatEntryDate(getValue() as string)}
			</span>
		),
	},
];

function formatEntryDate(value: string | Date): string {
	return new Intl.DateTimeFormat("en-US", {
		dateStyle: "short",
		timeZone: "UTC",
	}).format(new Date(value));
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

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

const ENTRIES_QUERY_KEY = ["admin", "entries"] as const;

const REASON_LABELS: Record<string, string> = {
	"outdated-info": "Outdated information",
	"wrong-pricing": "Wrong pricing",
	"broken-links": "Broken links",
	"missing-features": "Missing features",
	"incorrect-description": "Incorrect description",
	other: "Other",
};

interface UpdateRequestsDialogProps {
	entryId: string;
	entryName: string;
	open: boolean;
	onClose: () => void;
	onResolved: () => void;
}

function UpdateRequestsDialog({ entryId, entryName, open, onClose, onResolved }: UpdateRequestsDialogProps) {
	const { data: requests = [], refetch } = useQuery({
		queryKey: ["admin", "update-requests", entryId],
		queryFn: () => fetchEntryUpdateRequests({ data: { entryId } }),
		enabled: open,
	});

	async function handleResolve(id: string, status: "resolved" | "dismissed") {
		await resolveUpdateRequest({ data: { id, status } });
		refetch();
		onResolved();
	}

	return (
		<Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
			<DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Update requests — {entryName}</DialogTitle>
				</DialogHeader>
				{requests.length === 0 ? (
					<p className="py-4 text-center text-sm text-muted-foreground">No update requests for this entry.</p>
				) : (
					<div className="space-y-3">
						{requests.map((req) => (
							<div key={req._id} className="rounded-md border border-foreground/10 p-3 space-y-2">
								<div className="flex items-center justify-between gap-2">
									<span className={`text-xs font-medium px-1.5 py-0.5 rounded-full ${req.status === "pending" ? "bg-amber-500/15 text-amber-500" : req.status === "resolved" ? "bg-emerald-500/15 text-emerald-500" : "bg-foreground/10 text-muted-foreground"}`}>
										{req.status}
									</span>
					<span className="text-xs text-muted-foreground">
						{formatEntryDate(req.createdAt)}
					</span>
								</div>
								{req.reasons.length > 0 && (
									<div className="flex flex-wrap gap-1">
										{req.reasons.map((r) => (
											<span key={r} className="rounded bg-foreground/8 px-1.5 py-0.5 text-xs text-foreground/70">
												{REASON_LABELS[r] ?? r}
											</span>
										))}
									</div>
								)}
								{req.comment && (
									<p className="text-sm text-foreground/70 leading-relaxed">{req.comment}</p>
								)}
								{req.status === "pending" && (
									<div className="flex gap-2 pt-1">
										<Button onClick={() => handleResolve(req._id, "resolved")} size="sm" variant="outline">
											Mark resolved
										</Button>
										<Button onClick={() => handleResolve(req._id, "dismissed")} size="sm" variant="ghost">
											Dismiss
										</Button>
									</div>
								)}
							</div>
						))}
					</div>
				)}
			</DialogContent>
		</Dialog>
	);
}

function AdminEntries() {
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
