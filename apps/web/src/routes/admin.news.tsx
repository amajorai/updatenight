import { createFileRoute, useRouter } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";

interface NewsInput {
	title: string;
	summary: string;
	sourceUrl: string;
	sourceName: string;
	postedAt: string;
	topics: string;
	status: "draft" | "published";
}

const fetchAdminNews = createServerFn({ method: "GET" }).handler(async () => {
	try {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		const rawItems = await News.find({}).sort({ postedAt: -1 }).limit(100).lean();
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
		}));
	} catch {
		return [];
	}
});

const createNewsItem = createServerFn({ method: "POST" })
	.inputValidator((data: NewsInput) => data)
	.handler(async ({ data }) => {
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
	});

const updateNewsItem = createServerFn({ method: "POST" })
	.inputValidator((data: { id: string } & Partial<NewsInput>) => data)
	.handler(async ({ data }) => {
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
	});

const deleteNewsItem = createServerFn({ method: "POST" })
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		await News.findByIdAndDelete(data.id);
		return { ok: true };
	});

export const Route = createFileRoute("/admin/news")({
	loader: () => fetchAdminNews(),
	component: AdminNews,
});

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

const inputClass =
	"w-full rounded bg-foreground/8 px-3 py-1.5 text-sm text-foreground border border-foreground/15 focus:outline-none focus:border-[#F5C518]/50";

const emptyForm = (): NewsInput => ({
	title: "",
	summary: "",
	sourceUrl: "",
	sourceName: "",
	postedAt: new Date().toISOString().slice(0, 10),
	topics: "",
	status: "draft",
});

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

function NewsForm({
	initial,
	onSave,
	onCancel,
	saving,
}: {
	initial: NewsInput;
	onSave: (form: NewsInput) => void;
	onCancel: () => void;
	saving: boolean;
}) {
	const [form, setForm] = useState<NewsInput>(initial);

	function field(key: keyof NewsInput) {
		return (
			e: React.ChangeEvent<
				HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
			>,
		) => setForm((prev) => ({ ...prev, [key]: e.target.value }));
	}

	function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		onSave(form);
	}

	return (
		<form
			className="space-y-3 rounded bg-foreground/5 px-4 py-4"
			onSubmit={handleSubmit}
		>
			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label className="text-foreground/60 text-xs" htmlFor="title">
						Title
					</label>
					<input
						className={inputClass}
						id="title"
						onChange={field("title")}
						placeholder="Title"
						required
						type="text"
						value={form.title}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/60 text-xs" htmlFor="sourceName">
						Source Name
					</label>
					<input
						className={inputClass}
						id="sourceName"
						onChange={field("sourceName")}
						placeholder="Source Name"
						required
						type="text"
						value={form.sourceName}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/60 text-xs" htmlFor="sourceUrl">
						Source URL
					</label>
					<input
						className={inputClass}
						id="sourceUrl"
						onChange={field("sourceUrl")}
						placeholder="https://..."
						required
						type="url"
						value={form.sourceUrl}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/60 text-xs" htmlFor="postedAt">
						Posted At
					</label>
					<input
						className={inputClass}
						id="postedAt"
						onChange={field("postedAt")}
						required
						type="date"
						value={form.postedAt}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/60 text-xs" htmlFor="topics">
						Topics (comma-separated)
					</label>
					<input
						className={inputClass}
						id="topics"
						onChange={field("topics")}
						placeholder="ai, funding, tools"
						type="text"
						value={form.topics}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label className="text-foreground/60 text-xs" htmlFor="status">
						Status
					</label>
					<select
						className={inputClass}
						id="status"
						onChange={field("status")}
						value={form.status}
					>
						<option value="draft">draft</option>
						<option value="published">published</option>
					</select>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<label className="text-foreground/60 text-xs" htmlFor="summary">
					Summary
				</label>
				<textarea
					className={`${inputClass} resize-none`}
					id="summary"
					onChange={field("summary")}
					placeholder="Summary"
					required
					rows={3}
					value={form.summary}
				/>
			</div>
			<div className="flex justify-end gap-2">
				<button
					className="rounded px-3 py-1.5 text-xs text-foreground/60 transition-colors hover:text-foreground"
					onClick={onCancel}
					type="button"
				>
					Cancel
				</button>
				<button
					className="rounded bg-[#F5C518] px-3 py-1.5 text-xs font-medium text-black transition-opacity hover:opacity-90 disabled:opacity-50"
					disabled={saving}
					type="submit"
				>
					{saving ? "Saving..." : "Save"}
				</button>
			</div>
		</form>
	);
}

function AdminNews() {
	const items = Route.useLoaderData();
	const router = useRouter();
	const [mode, setMode] = useState<"idle" | "create" | { edit: string }>(
		"idle",
	);
	const [saving, setSaving] = useState(false);

	async function handleCreate(form: NewsInput) {
		setSaving(true);
		try {
			await createNewsItem({ data: form });
			await router.invalidate();
			setMode("idle");
		} finally {
			setSaving(false);
		}
	}

	async function handleUpdate(id: string, form: NewsInput) {
		setSaving(true);
		try {
			await updateNewsItem({ data: { id, ...form } });
			await router.invalidate();
			setMode("idle");
		} finally {
			setSaving(false);
		}
	}

	async function handleDelete(id: string, title: string) {
		if (!window.confirm(`Delete "${title}"? This cannot be undone.`)) return;
		setSaving(true);
		try {
			await deleteNewsItem({ data: { id } });
			await router.invalidate();
		} finally {
			setSaving(false);
		}
	}

	return (
		<div>
			<div className="mb-6 flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">News</h1>
				{mode === "idle" && (
					<button
						className="rounded bg-[#F5C518] px-3 py-1.5 text-xs font-medium text-black transition-opacity hover:opacity-90"
						onClick={() => setMode("create")}
						type="button"
					>
						+ New Item
					</button>
				)}
			</div>

			{mode === "create" && (
				<div className="mb-4">
					<NewsForm
						initial={emptyForm()}
						onCancel={() => setMode("idle")}
						onSave={handleCreate}
						saving={saving}
					/>
				</div>
			)}

			<div className="space-y-1">
				{items.map((item) => (
					<div key={item._id}>
						{typeof mode === "object" && mode.edit === item._id ? (
							<div className="mb-1">
								<NewsForm
									initial={itemToForm(item)}
									onCancel={() => setMode("idle")}
									onSave={(form) => handleUpdate(item._id, form)}
									saving={saving}
								/>
							</div>
						) : (
							<div className="flex items-center gap-3 rounded bg-foreground/5 px-4 py-3 transition-colors hover:bg-foreground/8">
								<span className="flex-1 truncate text-sm text-foreground">
									{item.title}
								</span>
								<span className="hidden text-foreground/40 text-xs sm:block">
									{item.sourceName}
								</span>
								<span
									className={`shrink-0 rounded px-2 py-0.5 text-xs ${
										item.status === "published"
											? "bg-emerald-500/15 text-emerald-400"
											: "bg-foreground/10 text-foreground/50"
									}`}
								>
									{item.status}
								</span>
								<button
									className="shrink-0 rounded px-2 py-0.5 text-xs text-foreground/50 transition-colors hover:text-foreground"
									onClick={() => setMode({ edit: item._id })}
									type="button"
								>
									Edit
								</button>
								<button
									className="shrink-0 rounded px-2 py-0.5 text-xs text-red-400/70 transition-colors hover:text-red-400"
									disabled={saving}
									onClick={() => handleDelete(item._id, item.title)}
									type="button"
								>
									Delete
								</button>
							</div>
						)}
					</div>
				))}
				{items.length === 0 && mode !== "create" && (
					<div className="py-8 text-center text-sm text-foreground/40">
						No news items.
					</div>
				)}
			</div>
		</div>
	);
}
