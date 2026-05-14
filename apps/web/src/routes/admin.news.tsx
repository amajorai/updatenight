import { createFileRoute, useRouter } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardAction,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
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
import { ToggleGroup, ToggleGroupItem } from "@updatenight/ui/components/toggle-group";
import { useState } from "react";

const PAGE_SIZE = 20;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface NewsInput {
	title: string;
	summary: string;
	sourceUrl: string;
	sourceName: string;
	postedAt: string;
	topics: string;
	status: "draft" | "published";
}

type NewsItem = {
	_id: string;
	title: string;
	summary: string;
	sourceUrl: string;
	sourceName: string;
	status: "draft" | "published";
	topics: string[];
	postedAt: string;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const EMPTY_FORM: NewsInput = {
	title: "",
	summary: "",
	sourceUrl: "",
	sourceName: "",
	postedAt: new Date().toISOString().slice(0, 10),
	topics: "",
	status: "draft",
};

function itemToForm(item: NewsItem): NewsInput {
	return {
		title: item.title,
		summary: item.summary,
		sourceUrl: item.sourceUrl,
		sourceName: item.sourceName,
		postedAt: item.postedAt.slice(0, 10),
		topics: item.topics.join(", "),
		status: item.status,
	};
}

function formatDate(iso: string): string {
	return new Date(iso).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}

// ---------------------------------------------------------------------------
// Server functions
// ---------------------------------------------------------------------------

const fetchAdminNews = createServerFn({ method: "GET" }).handler(async () => {
	try {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		const rawItems = await News.find({}).sort({ postedAt: -1 }).limit(500).lean();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		return (rawItems as any[]).map((n) => ({
			_id: n._id.toString(),
			title: n.title,
			summary: n.summary,
			sourceUrl: n.sourceUrl,
			sourceName: n.sourceName,
			status: n.status as "draft" | "published",
			topics: n.topics as string[],
			postedAt: n.postedAt.toISOString(),
		})) as NewsItem[];
	} catch {
		return [] as NewsItem[];
	}
});

const createNewsItem = createServerFn({ method: "POST" })
	.inputValidator((data: NewsInput) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			const item = new News({
				title: data.title,
				summary: data.summary,
				sourceUrl: data.sourceUrl,
				sourceName: data.sourceName,
				postedAt: new Date(data.postedAt),
				ingestedAt: new Date(),
				topics: data.topics
					? data.topics
							.split(",")
							.map((t) => t.trim())
							.filter(Boolean)
					: [],
				status: data.status,
			});
			await item.save();
			return { ok: true };
		} catch (err) {
			const message = err instanceof Error ? err.message : "Unknown error creating news item";
			return { ok: false, error: message };
		}
	});

const updateNewsItem = createServerFn({ method: "POST" })
	.inputValidator((data: { id: string } & Partial<NewsInput>) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			const { id, ...rest } = data;
			const update: Record<string, unknown> = {};
			if (rest.title !== undefined) update.title = rest.title;
			if (rest.summary !== undefined) update.summary = rest.summary;
			if (rest.sourceUrl !== undefined) update.sourceUrl = rest.sourceUrl;
			if (rest.sourceName !== undefined) update.sourceName = rest.sourceName;
			if (rest.status !== undefined) update.status = rest.status;
			if (rest.postedAt !== undefined) update.postedAt = new Date(rest.postedAt);
			if (rest.topics !== undefined) {
				update.topics = rest.topics
					? rest.topics
							.split(",")
							.map((t) => t.trim())
							.filter(Boolean)
					: [];
			}
			await News.findByIdAndUpdate(id, update);
			return { ok: true };
		} catch (err) {
			const message = err instanceof Error ? err.message : "Unknown error updating news item";
			return { ok: false, error: message };
		}
	});

const deleteNewsItem = createServerFn({ method: "POST" })
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			await News.findByIdAndDelete(data.id);
			return { ok: true };
		} catch (err) {
			const message = err instanceof Error ? err.message : "Unknown error deleting news item";
			return { ok: false, error: message };
		}
	});

const bulkPublishNews = createServerFn({ method: "POST" })
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			await News.updateMany(
				{ _id: { $in: data.ids } },
				{ $set: { status: "published" } },
			);
			return { ok: true };
		} catch (err) {
			const message = err instanceof Error ? err.message : "Bulk publish failed";
			return { ok: false, error: message };
		}
	});

const bulkDeleteNews = createServerFn({ method: "POST" })
	.inputValidator((data: { ids: string[] }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			await News.deleteMany({ _id: { $in: data.ids } });
			return { ok: true };
		} catch (err) {
			const message = err instanceof Error ? err.message : "Bulk delete failed";
			return { ok: false, error: message };
		}
	});

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute("/admin/news")({
	loader: () => fetchAdminNews(),
	component: AdminNews,
});

// ---------------------------------------------------------------------------
// NewsForm — used inside Dialog for create and edit
// ---------------------------------------------------------------------------

interface NewsFormProps {
	initial: NewsInput;
	submitLabel: string;
	onSubmit: (values: NewsInput) => Promise<void>;
	onCancel: () => void;
	error: string | null;
	saving: boolean;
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

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-title">
						Title <span className="text-red-400">*</span>
					</label>
					<Input
						id="f-title"
						onChange={(e) => set("title", e.target.value)}
						required
						type="text"
						value={form.title}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-sourceName">
						Source Name <span className="text-red-400">*</span>
					</label>
					<Input
						id="f-sourceName"
						onChange={(e) => set("sourceName", e.target.value)}
						required
						type="text"
						value={form.sourceName}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-sourceUrl">
						Source URL <span className="text-red-400">*</span>
					</label>
					<Input
						id="f-sourceUrl"
						onChange={(e) => set("sourceUrl", e.target.value)}
						required
						type="url"
						value={form.sourceUrl}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-postedAt">
						Posted At <span className="text-red-400">*</span>
					</label>
					<Input
						id="f-postedAt"
						onChange={(e) => set("postedAt", e.target.value)}
						required
						type="date"
						value={form.postedAt}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-topics">
						Topics <span className="text-foreground/30">(comma-separated)</span>
					</label>
					<Input
						id="f-topics"
						onChange={(e) => set("topics", e.target.value)}
						placeholder="ai, funding, tools"
						type="text"
						value={form.topics}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/50 text-xs" htmlFor="f-status">
						Status
					</label>
					<NativeSelect
						className="w-full"
						id="f-status"
						onChange={(e) => set("status", e.target.value as NewsInput["status"])}
						value={form.status}
					>
						<NativeSelectOption value="draft">draft</NativeSelectOption>
						<NativeSelectOption value="published">published</NativeSelectOption>
					</NativeSelect>
				</div>
			</div>

			<div className="flex flex-col gap-1">
				<label className="text-foreground/50 text-xs" htmlFor="f-summary">
					Summary <span className="text-red-400">*</span>
				</label>
				<Textarea
					className="resize-y"
					id="f-summary"
					onChange={(e) => set("summary", e.target.value)}
					required
					rows={3}
					value={form.summary}
				/>
			</div>

			<div className="flex gap-2 pt-1">
				<Button disabled={saving} size="sm" type="submit">
					{saving ? "Saving…" : submitLabel}
				</Button>
				<Button onClick={onCancel} size="sm" type="button" variant="ghost">
					Cancel
				</Button>
			</div>
		</form>
	);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function AdminNews() {
	const items = Route.useLoaderData();
	const router = useRouter();

	const [filter, setFilter] = useState<string>("all");
	const [page, setPage] = useState(1);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [createOpen, setCreateOpen] = useState(false);
	const [editItem, setEditItem] = useState<NewsItem | null>(null);
	const [saving, setSaving] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	const [deletingId, setDeletingId] = useState<string | null>(null);
	const [publishingId, setPublishingId] = useState<string | null>(null);
	const [bulkBusy, setBulkBusy] = useState(false);

	const filtered = filter === "all" ? items : items.filter((n) => n.status === filter);
	const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
	const safePage = Math.min(page, totalPages);
	const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

	const pageIds = paginated.map((n) => n._id);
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

	async function handleCreate(values: NewsInput) {
		setSaving(true);
		setFormError(null);
		try {
			const result = await createNewsItem({ data: values });
			if (!result.ok) {
				setFormError(result.error ?? "Failed to create news item");
				return;
			}
			setCreateOpen(false);
			await router.invalidate();
		} finally {
			setSaving(false);
		}
	}

	async function handleUpdate(id: string, values: NewsInput) {
		setSaving(true);
		setFormError(null);
		try {
			const result = await updateNewsItem({ data: { id, ...values } });
			if (!result.ok) {
				setFormError(result.error ?? "Failed to update news item");
				return;
			}
			setEditItem(null);
			await router.invalidate();
		} finally {
			setSaving(false);
		}
	}

	async function handleDelete(id: string) {
		setDeletingId(id);
		try {
			await deleteNewsItem({ data: { id } });
			await router.invalidate();
		} finally {
			setDeletingId(null);
		}
	}

	async function handlePublish(id: string) {
		setPublishingId(id);
		try {
			await bulkPublishNews({ data: { ids: [id] } });
			await router.invalidate();
		} finally {
			setPublishingId(null);
		}
	}

	async function handleBulkAction(action: "publish" | "delete") {
		const ids = [...selected];
		setBulkBusy(true);
		try {
			if (action === "publish") {
				await bulkPublishNews({ data: { ids } });
			} else {
				await bulkDeleteNews({ data: { ids } });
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
				<h1 className="font-medium text-foreground text-xl">News</h1>
				<div className="flex items-center gap-2">
					<ToggleGroup
						onValueChange={(values) => changeFilter(values[0] ?? "all")}
						value={[filter]}
					>
						{["all", "draft", "published"].map((s) => (
							<ToggleGroupItem key={s} size="sm" value={s}>
								{s}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
					<Button
						onClick={() => { setFormError(null); setCreateOpen(true); }}
						size="sm"
						type="button"
					>
						+ New item
					</Button>
				</div>
			</div>

			{/* Create dialog */}
			<Dialog
				onOpenChange={(open) => { setCreateOpen(open); if (!open) setFormError(null); }}
				open={createOpen}
			>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>New news item</DialogTitle>
					</DialogHeader>
					<NewsForm
						error={formError}
						initial={EMPTY_FORM}
						key={String(createOpen)}
						onCancel={() => { setCreateOpen(false); setFormError(null); }}
						onSubmit={handleCreate}
						saving={saving}
						submitLabel="Create item"
					/>
				</DialogContent>
			</Dialog>

			{/* Edit dialog */}
			<Dialog
				onOpenChange={(open) => { if (!open) { setEditItem(null); setFormError(null); } }}
				open={editItem !== null}
			>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>Edit: {editItem?.title}</DialogTitle>
					</DialogHeader>
					{editItem && (
						<NewsForm
							error={formError}
							initial={itemToForm(editItem)}
							key={editItem._id}
							onCancel={() => { setEditItem(null); setFormError(null); }}
							onSubmit={(values) => handleUpdate(editItem._id, values)}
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
						{filtered.length} item{filtered.length === 1 ? "" : "s"}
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
							<Button disabled={bulkBusy} onClick={() => handleBulkAction("delete")} size="sm" type="button" variant="destructive">
								{bulkBusy ? "…" : "Delete"}
							</Button>
						</div>
					</div>
				</div>
			)}

			{/* News list */}
			<div className="space-y-3">
				{paginated.map((item) => (
					<Card key={item._id} className="bg-foreground/[0.03] shadow-none ring-0" size="sm">
						<CardHeader>
							<CardTitle className="flex items-center gap-2 text-sm">
								<input
									aria-label={`Select ${item.title}`}
									checked={selected.has(item._id)}
									className="h-3.5 w-3.5 shrink-0 accent-primary"
									onChange={() => toggleOne(item._id)}
									type="checkbox"
								/>
								{item.title}
							</CardTitle>
							<CardDescription className="pl-[22px] text-xs">
								{item.sourceName} · {formatDate(item.postedAt)}
							</CardDescription>
							<CardAction>
								<Badge
									className={
										item.status === "published"
											? "border-transparent bg-emerald-500/15 text-emerald-400"
											: undefined
									}
									variant="outline"
								>
									{item.status}
								</Badge>
							</CardAction>
						</CardHeader>
						{(item.summary || item.topics.length > 0) && (
							<CardContent className="space-y-2">
								{item.summary && (
									<p className="line-clamp-2 text-foreground/60 text-xs leading-relaxed">
										{item.summary}
									</p>
								)}
								{item.topics.length > 0 && (
									<div className="flex flex-wrap gap-1">
										{item.topics.map((topic) => (
											<Badge key={topic} className="text-xs text-foreground/50" variant="outline">
												{topic}
											</Badge>
										))}
									</div>
								)}
							</CardContent>
						)}
						<CardFooter className="gap-2 border-t border-foreground/5 pt-3">
							<Button
								onClick={() => { setFormError(null); setEditItem(item); }}
								size="sm"
								type="button"
								variant="ghost"
							>
								Edit
							</Button>
							{item.status === "draft" && (
								<Button
									disabled={publishingId === item._id}
									onClick={() => handlePublish(item._id)}
									size="sm"
									type="button"
								>
									{publishingId === item._id ? "…" : "Publish"}
								</Button>
							)}
							<Button
								disabled={deletingId === item._id}
								onClick={() => handleDelete(item._id)}
								size="sm"
								type="button"
								variant="destructive"
							>
								{deletingId === item._id ? "…" : "Delete"}
							</Button>
						</CardFooter>
					</Card>
				))}
				{filtered.length === 0 && (
					<div className="py-8 text-center text-sm text-foreground/40">No news items.</div>
				)}
			</div>

			{/* Pagination */}
			{totalPages > 1 && (
				<div className="mt-4 flex items-center justify-between">
					<span className="text-foreground/40 text-xs">
						Page {safePage} of {totalPages} · {filtered.length} total
					</span>
					<div className="flex items-center gap-1">
						<Button disabled={safePage === 1} onClick={() => setPage(1)} size="sm" variant="ghost">
							«
						</Button>
						<Button disabled={safePage === 1} onClick={() => setPage((p) => p - 1)} size="sm" variant="ghost">
							‹ Prev
						</Button>
						<Button
							disabled={safePage === totalPages}
							onClick={() => setPage((p) => p + 1)}
							size="sm"
							variant="ghost"
						>
							Next ›
						</Button>
						<Button
							disabled={safePage === totalPages}
							onClick={() => setPage(totalPages)}
							size="sm"
							variant="ghost"
						>
							»
						</Button>
					</div>
				</div>
			)}
		</div>
	);
}
