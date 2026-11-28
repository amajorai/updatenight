"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import type { ComponentPreview } from "@updatenight/types";
import { CATALOG_ENTRY_KINDS, COMPONENT_DEMO_IDS } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
import {
	ArchiveIcon,
	BotIcon,
	CheckCircleIcon,
	CheckIcon,
	EditIcon,
	FlagIcon,
	Loader2Icon,
	TrashIcon,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { sileo } from "sileo";
import { DataGrid } from "@/src/components/data-grid/data-grid";
import { DataGridFilterMenu } from "@/src/components/data-grid/data-grid-filter-menu";
import { getDataGridSelectColumn } from "@/src/components/data-grid/data-grid-select-column";
import { DataGridSortMenu } from "@/src/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@/src/components/data-grid/data-grid-view-menu";
import { PageHeader } from "@/src/components/page-header";
import { useDataGrid } from "@/src/hooks/use-data-grid";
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
	const kind = CATALOG_ENTRY_KINDS.find((value) => value === entry.kind);
	if (!kind) {
		throw new Error(`Unsupported entry kind: ${entry.kind}`);
	}
	return {
		kind,
		name: entry.name,
		slug:
			entry.kind === "component"
				? (entry.componentSlug ?? entry.slug)
				: entry.slug,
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
		parentLibraryId: entry.parentLibraryId,
		componentSlug: entry.componentSlug,
		componentPreview: entry.componentPreview,
	};
}

function buildEntryPatch(
	row: EntryRow,
	origRow: EntryRow
): Partial<EntryInput> {
	const patch: Partial<EntryInput> = {};
	if (row.name !== origRow.name) {
		patch.name = row.name;
	}
	if (row.tagline !== origRow.tagline) {
		patch.tagline = row.tagline;
	}
	if (row.status !== origRow.status) {
		patch.status = row.status as EntryInput["status"];
	}
	if (row.kind !== origRow.kind) {
		patch.kind = row.kind as EntryInput["kind"];
	}
	if (row.pricing !== origRow.pricing) {
		patch.pricing = row.pricing as EntryInput["pricing"];
	}
	if (row.featured !== origRow.featured) {
		patch.featured = row.featured;
	}
	return patch;
}

function makeComponentPreview(type: string): ComponentPreview | undefined {
	if (type === "demo") {
		return { type, demoId: COMPONENT_DEMO_IDS[0] };
	}
	if (type === "image" || type === "video") {
		return { type, url: "" };
	}
	return;
}

function getEntrySlugLabel(kind: EntryInput["kind"]): string {
	if (kind === "component") {
		return "Component slug";
	}
	if (kind === "component-library") {
		return "Library slug";
	}
	return "Slug";
}

const REASON_LABELS: Record<string, string> = {
	"outdated-info": "Outdated information",
	"wrong-pricing": "Wrong pricing",
	"broken-links": "Broken links",
	"missing-features": "Missing features",
	"incorrect-description": "Incorrect description",
	other: "Other",
};

const ENTRIES_QUERY_KEY = ["admin", "entries"] as const;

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
					{ value: "component-library", label: "Component library" },
					{ value: "component", label: "Component page" },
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
		header: () => "AI",
		size: 70,
		cell: ({ getValue }) => {
			const v = getValue() as boolean | "processing";
			if (v === "processing") {
				return (
					<Loader2Icon className="size-3 animate-spin text-muted-foreground" />
				);
			}
			return (
				<span
					className={`inline-flex font-medium text-xs ${v ? "text-emerald-500" : "text-muted-foreground"}`}
				>
					{v ? <CheckIcon className="size-3.5" /> : "–"}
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
			if (count === 0) {
				return <span className="px-2 text-muted-foreground text-xs">–</span>;
			}
			return (
				<span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-medium text-amber-500 text-xs">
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
			<span className="px-2 font-mono text-muted-foreground text-xs">
				{getValue() as string}
			</span>
		),
	},
	{
		accessorKey: "aiModel",
		header: "Model",
		size: 160,
		cell: ({ getValue }) => {
			const model = getValue() as string | null | undefined;
			return (
				<span className="px-2 font-mono text-muted-foreground text-xs">
					{model || "–"}
				</span>
			);
		},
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
	{
		id: "brand",
		header: "Brand",
		size: 150,
		accessorFn: (row) =>
			typeof row.brandId === "object" && row.brandId ? row.brandId.name : "",
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		id: "source",
		header: "Source",
		size: 100,
		accessorFn: (row) => row.source?.kind ?? "",
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		accessorKey: "viewCount",
		header: "Views",
		size: 80,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs tabular-nums">
				{(getValue() as number) ?? 0}
			</span>
		),
	},
	{
		id: "categories",
		header: "Categories",
		size: 200,
		accessorFn: (row) => row.categories?.join(", ") ?? "",
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		id: "tagCount",
		header: "Tags",
		size: 80,
		accessorFn: (row) => row.tags?.length ?? 0,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs tabular-nums">
				{(getValue() as number) || "–"}
			</span>
		),
	},
	{
		accessorKey: "publishedAt",
		header: "Published",
		size: 110,
		cell: ({ getValue }) => {
			const value = getValue() as string | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs">
					{value ? new Date(value).toLocaleDateString() : "–"}
				</span>
			);
		},
	},
	{
		accessorKey: "updatedAt",
		header: "Updated",
		size: 110,
		cell: ({ getValue }) => {
			const value = getValue() as string | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs">
					{value ? new Date(value).toLocaleDateString() : "–"}
				</span>
			);
		},
	},
	{
		accessorKey: "sponsored",
		header: "Sponsored",
		size: 90,
		cell: ({ getValue }) => {
			const value = getValue() as boolean | undefined;
			return (
				<span
					className={`inline-flex px-2 text-xs ${value ? "text-emerald-500" : "text-muted-foreground"}`}
				>
					{value ? <CheckIcon className="size-3.5" /> : "–"}
				</span>
			);
		},
	},
];

// ---------------------------------------------------------------------------
// EntryForm
// ---------------------------------------------------------------------------

interface EntryFormProps {
	error: string | null;
	initial: EntryInput;
	libraries: EntryRow[];
	onCancel: () => void;
	onSubmit: (values: EntryInput) => Promise<void>;
	saving: boolean;
	submitLabel: string;
}

function EntryForm({
	initial,
	submitLabel,
	libraries,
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
		if (form.kind === "component") {
			await onSubmit({ ...form, componentSlug: form.slug });
			return;
		}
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
						onChange={(e) => {
							const nextKind = CATALOG_ENTRY_KINDS.find(
								(kind) => kind === e.target.value
							);
							if (!nextKind) {
								return;
							}
							setForm((previous) =>
								nextKind === "component"
									? { ...previous, kind: nextKind }
									: {
											...previous,
											kind: nextKind,
											parentLibraryId: undefined,
											componentSlug: undefined,
											componentPreview: undefined,
										}
							);
						}}
						value={form.kind}
					>
						<option value="tool">tool</option>
						<option value="skill">skill</option>
						<option value="mcp">mcp</option>
						<option value="component-library">component library</option>
						<option value="component">component page</option>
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

			{form.kind === "component" && (
				<div className="rounded-lg border border-border bg-muted/20 p-4">
					<p className="mb-3 font-medium text-sm">Component page</p>
					<div className="grid gap-4 sm:grid-cols-2">
						<div className="flex flex-col gap-1">
							<label
								className="font-normal text-foreground/50 text-xs"
								htmlFor="f-parent-library"
							>
								Library folder <span className="text-red-400">*</span>
							</label>
							<select
								className="rounded border border-input bg-background px-2 py-1.5 text-sm"
								id="f-parent-library"
								onChange={(e) => set("parentLibraryId", e.target.value)}
								required
								value={form.parentLibraryId ?? ""}
							>
								<option disabled value="">
									Choose a component library
								</option>
								{libraries
									.filter((library) => library.status !== "archived")
									.map((library) => (
										<option key={library._id} value={library._id}>
											{library.name}
										</option>
									))}
							</select>
						</div>
						<div className="flex flex-col gap-1">
							<label
								className="font-normal text-foreground/50 text-xs"
								htmlFor="f-component-preview-type"
							>
								Preview type <span className="text-red-400">*</span>
							</label>
							<select
								className="rounded border border-input bg-background px-2 py-1.5 text-sm"
								id="f-component-preview-type"
								onChange={(e) =>
									set("componentPreview", makeComponentPreview(e.target.value))
								}
								required
								value={form.componentPreview?.type ?? ""}
							>
								<option disabled value="">
									Choose a preview
								</option>
								<option value="demo">Live shadcn demo</option>
								<option value="image">Screenshot</option>
								<option value="video">Video</option>
							</select>
						</div>
						{form.componentPreview?.type === "demo" && (
							<div className="flex flex-col gap-1 sm:col-span-2">
								<label
									className="font-normal text-foreground/50 text-xs"
									htmlFor="f-component-demo"
								>
									Live demo <span className="text-red-400">*</span>
								</label>
								<select
									className="rounded border border-input bg-background px-2 py-1.5 text-sm"
									id="f-component-demo"
									onChange={(e) => {
										const demoId = COMPONENT_DEMO_IDS.find(
											(value) => value === e.target.value
										);
										if (demoId) {
											set("componentPreview", { type: "demo", demoId });
										}
									}}
									required
									value={form.componentPreview.demoId}
								>
									{COMPONENT_DEMO_IDS.map((demoId) => (
										<option key={demoId} value={demoId}>
											{demoId}
										</option>
									))}
								</select>
							</div>
						)}
						{(form.componentPreview?.type === "image" ||
							form.componentPreview?.type === "video") && (
							<div className="flex flex-col gap-1 sm:col-span-2">
								<label
									className="font-normal text-foreground/50 text-xs"
									htmlFor="f-component-preview-url"
								>
									HTTPS preview URL <span className="text-red-400">*</span>
								</label>
								<input
									className="rounded border border-input bg-background px-2 py-1.5 text-sm"
									id="f-component-preview-url"
									onChange={(e) => {
										const preview = form.componentPreview;
										if (
											preview?.type === "image" ||
											preview?.type === "video"
										) {
											set("componentPreview", {
												...preview,
												url: e.target.value,
											});
										}
									}}
									required
									type="url"
									value={form.componentPreview.url}
								/>
								<p className="text-muted-foreground text-xs">
									Media stays in the gallery; remote component code is never
									run.
								</p>
							</div>
						)}
					</div>
				</div>
			)}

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
						{getEntrySlugLabel(form.kind)}{" "}
						<span className="text-red-400">*</span>
					</label>
					<input
						className="rounded border border-input bg-background px-2 py-1.5 text-sm"
						id="f-slug"
						onChange={(e) => {
							setAutoSlug(false);
							set("slug", e.target.value);
						}}
						placeholder="auto-generated from name"
						required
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
				<Checkbox
					checked={form.featured}
					id="f-featured"
					onCheckedChange={(checked) => set("featured", checked === true)}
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

function getStatusClass(status: string): string {
	if (status === "pending") {
		return "bg-amber-500/15 text-amber-500";
	}
	if (status === "resolved") {
		return "bg-emerald-500/15 text-emerald-500";
	}
	return "bg-foreground/10 text-muted-foreground";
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
					Update requests for {entryName}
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
				sileo.success({ title: "Saved" });
			}
		},
		onRowsDelete: async (rows) => {
			const ids = rows.map((r) => r._id);
			patchCache((prev) => prev.filter((r) => !ids.includes(r._id)));
			const result = await bulkHardDeleteEntriesAction(ids);
			if (!result.ok) {
				invalidate();
				sileo.error({ title: result.error ?? "Delete failed" });
				return;
			}
			sileo.success({
				title: `Deleted ${ids.length} entr${ids.length === 1 ? "y" : "ies"}`,
			});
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

	async function handlePublish(id: string) {
		patchCache((prev) =>
			prev.map((r) => (r._id === id ? { ...r, status: "published" } : r))
		);
		try {
			const result = await publishEntryAction(id);
			if (!result.ok) {
				invalidate();
				sileo.error({ title: result.error ?? "Publish failed" });
				return;
			}
			sileo.success({ title: "Published" });
		} catch (err) {
			invalidate();
			sileo.error({
				title:
					err instanceof Error ? err.message : "An unexpected error occurred",
			});
		}
	}

	async function handleArchive(id: string) {
		patchCache((prev) =>
			prev.map((r) => (r._id === id ? { ...r, status: "archived" } : r))
		);
		try {
			const result = await archiveEntryAction(id);
			if (!result.ok) {
				invalidate();
				sileo.error({ title: result.error ?? "Archive failed" });
				return;
			}
			sileo.success({ title: "Archived" });
		} catch (err) {
			invalidate();
			sileo.error({
				title:
					err instanceof Error ? err.message : "An unexpected error occurred",
			});
		}
	}

	async function handleProcess(id: string) {
		patchCache((prev) =>
			prev.map((r) =>
				r._id === id ? { ...r, aiProcessed: "processing" as const } : r
			)
		);
		try {
			const result = await processEntryAction(id);
			if (!result.ok) {
				invalidate();
				sileo.error({ title: result.error ?? "Process failed" });
				return;
			}
			sileo.success({ title: "Processing…" });
			setTimeout(() => invalidate(), 55_000);
		} catch (err) {
			invalidate();
			sileo.error({
				title:
					err instanceof Error ? err.message : "An unexpected error occurred",
			});
		}
	}

	async function doBulkPublish(ids: string[]) {
		patchCache((prev) =>
			prev.map((r) => (ids.includes(r._id) ? { ...r, status: "published" } : r))
		);
		const r = await bulkPublishEntriesAction(ids);
		if (!r.ok) {
			invalidate();
			sileo.error({ title: r.error ?? "Failed" });
			return;
		}
		sileo.success({ title: `Published ${ids.length}` });
	}

	async function doBulkArchive(ids: string[]) {
		patchCache((prev) =>
			prev.map((r) => (ids.includes(r._id) ? { ...r, status: "archived" } : r))
		);
		const r = await bulkArchiveEntriesAction(ids);
		if (!r.ok) {
			invalidate();
			sileo.error({ title: r.error ?? "Failed" });
			return;
		}
		sileo.success({ title: `Archived ${ids.length}` });
	}

	async function doBulkProcess(ids: string[]) {
		patchCache((prev) =>
			prev.map((r) =>
				ids.includes(r._id) ? { ...r, aiProcessed: "processing" as const } : r
			)
		);
		const r = await bulkProcessEntriesAction(ids);
		if (!r.ok) {
			invalidate();
			sileo.error({ title: r.error ?? "Failed" });
			return;
		}
		sileo.success({ title: `Processing ${ids.length}…` });
		setTimeout(() => invalidate(), 55_000);
	}

	async function doBulkDelete(ids: string[]) {
		patchCache((prev) => prev.filter((r) => !ids.includes(r._id)));
		const r = await bulkHardDeleteEntriesAction(ids);
		if (!r.ok) {
			invalidate();
			sileo.error({ title: r.error ?? "Failed" });
			return;
		}
		sileo.success({ title: `Deleted ${ids.length}` });
	}

	async function handleBulkAction(
		action: "publish" | "archive" | "process" | "delete"
	) {
		if (!selectedIds.length) {
			return;
		}
		if (
			action === "delete" &&
			// biome-ignore lint/suspicious/noAlert: inline confirmation for destructive bulk action
			!window.confirm(
				`Permanently delete ${selectedIds.length} entr${selectedIds.length === 1 ? "y" : "ies"}?`
			)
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
			sileo.error({
				title:
					err instanceof Error ? err.message : "An unexpected error occurred",
			});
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
						// biome-ignore lint/suspicious/noAlert: inline confirmation for destructive row action
						if (!window.confirm(`Permanently delete "${row.name}"?`)) {
							return;
						}
						patchCache((prev) => prev.filter((r) => r._id !== row._id));
						const result = await hardDeleteEntryAction(row._id);
						if (!result.ok) {
							invalidate();
							sileo.error({ title: result.error ?? "Delete failed" });
							return;
						}
						sileo.success({ title: "Deleted" });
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
