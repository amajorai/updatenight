import { adminMiddleware } from "@/middleware/auth";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
	type NewsApi,
	NewsView,
} from "@updatenight/ui/components/admin/news/news-view";
import type { NewsInput, NewsRow } from "@updatenight/ui/lib/admin/news";

// Server functions stay in this route file (the admin middleware check in
// src/middleware/auth.security.test.ts reads them here); the page UI is the
// shared news view in packages/ui.

// ---------------------------------------------------------------------------
// Server functions
// ---------------------------------------------------------------------------

export const fetchAdminNews = createServerFn({ method: "GET" }).middleware([adminMiddleware])
	.inputValidator((data: { search?: string; status?: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			// The search is plain text: its special characters are escaped.
			const literal = (data.search ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			const text = { $options: "i", $regex: literal };
			const filter = {
				...(data.status ? { status: data.status } : {}),
				...(data.search
					? { $or: [{ title: text }, { sourceName: text }, { sourceUrl: text }] }
					: {}),
			};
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

export const createNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: NewsInput) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			const sourceUrl = data.sourceUrl.trim();
			const sourceName = data.sourceName.trim();
			// The story's outlet profile; a failed lookup answers undefined and
			// never fails the save (the next outlet sweep tries again).
			const { linkStoryOutlet } = await import("@updatenight/scraper");
			const brandId = await linkStoryOutlet(sourceUrl, sourceName);
			await News.create({
				title: data.title.trim(),
				summary: data.summary.trim(),
				sourceUrl,
				sourceName,
				...(brandId ? { brandId } : {}),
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

/**
 * When an edit changes a story's address, links the outlet of the new one
 * into `patch`. Answers true when the new address has no outlet, so the old
 * link is removed and the next outlet sweep tries again.
 */
async function relinkOutlet(id: string, patch: Record<string, unknown>): Promise<boolean> {
	if (typeof patch.sourceUrl !== "string") return false;
	const { News } = await import("@updatenight/db");
	const current = (await News.findById(id).select("sourceUrl sourceName").lean()) as { sourceName?: string; sourceUrl?: string } | null;
	if (!current || current.sourceUrl === patch.sourceUrl) return false;
	const { linkStoryOutlet } = await import("@updatenight/scraper");
	const name = typeof patch.sourceName === "string" ? patch.sourceName : (current.sourceName ?? "");
	const brandId = await linkStoryOutlet(patch.sourceUrl, name);
	if (brandId) patch.brandId = brandId;
	return !brandId;
}

export const updateNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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
			const unset = await relinkOutlet(id, patch);
			await News.findByIdAndUpdate(id, { $set: patch, ...(unset ? { $unset: { brandId: 1 } } : {}) });
			return { ok: true };
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Failed to update" };
		}
	});

export const publishNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const unpublishNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const deleteNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const bulkDeleteNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const bulkPublishNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const processNewsFn = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { processNewsById } = await import("@updatenight/ai");
			return processNewsById(data.id);
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Process failed" };
		}
	});

export const bulkProcessNewsFn = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

const newsApi: NewsApi = {
	// processNewsById runs the AI before the server function answers.
	aiProcessing: "inline",
	bulkDelete: (ids) => bulkDeleteNews({ data: { ids } }),
	bulkProcess: (ids) => bulkProcessNewsFn({ data: { ids } }),
	bulkPublish: (ids) => bulkPublishNews({ data: { ids } }),
	create: (input) => createNews({ data: input }),
	fetchAll: (search) => fetchAdminNews({ data: { search } }),
	process: (id) => processNewsFn({ data: { id } }),
	publish: (id) => publishNews({ data: { id } }),
	remove: (id) => deleteNews({ data: { id } }),
	unpublish: (id) => unpublishNews({ data: { id } }),
	update: (id, patch) => updateNews({ data: { id, ...patch } }),
};

function AdminNews() {
	return <NewsView api={newsApi} />;
}
