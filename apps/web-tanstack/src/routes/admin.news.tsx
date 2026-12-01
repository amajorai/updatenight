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

export const createNews = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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
			await News.findByIdAndUpdate(id, { $set: patch });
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
	fetchAll: () => fetchAdminNews({ data: {} }),
	process: (id) => processNewsFn({ data: { id } }),
	publish: (id) => publishNews({ data: { id } }),
	remove: (id) => deleteNews({ data: { id } }),
	unpublish: (id) => unpublishNews({ data: { id } }),
	update: (id, patch) => updateNews({ data: { id, ...patch } }),
};

function AdminNews() {
	return <NewsView api={newsApi} />;
}
