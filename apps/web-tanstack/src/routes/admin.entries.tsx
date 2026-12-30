import { adminMiddleware } from "@/middleware/auth";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
	type EntriesApi,
	EntriesView,
} from "@updatenight/ui/components/admin/entries/entries-view";
import {
	BASIC_ENTRY_KINDS,
	type EntryInput,
	type EntryRow,
	type UpdateRequestRow,
} from "@updatenight/ui/lib/admin/entries";
import { slugify } from "@updatenight/ui/lib/admin/slugify";

// Server functions stay in this route file (the admin middleware check in
// src/middleware/auth.security.test.ts reads them here); the page UI is the
// shared entries view in packages/ui.

// ---------------------------------------------------------------------------
// Server functions
// ---------------------------------------------------------------------------

export const fetchAdminEntries = createServerFn({ method: "GET" }).middleware([adminMiddleware])
	.inputValidator((data: { search?: string; status?: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry, UpdateRequest } = await import("@updatenight/db");
			await connectMongo();
			// The search is plain text: its special characters are escaped.
			const literal = (data.search ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			const text = { $options: "i", $regex: literal };
			const filter = {
				...(data.status ? { status: data.status } : {}),
				...(data.search
					? { $or: [{ name: text }, { slug: text }, { homepageUrl: text }] }
					: {}),
			};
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

export const createEntry = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const updateEntry = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string } & Partial<EntryInput>) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();
			const { id, ...rest } = data;
			const patch: Record<string, unknown> = {};
			if (rest.kind !== undefined) patch.kind = rest.kind;
			if (rest.name !== undefined) patch.name = rest.name.trim();
			if (rest.slug !== undefined) {
				const slug = rest.slug.trim() || slugify(rest.name ?? "");
				if (!slug) return { ok: false, error: "Enter a slug." };
				patch.slug = slug;
			}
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
				// The form sends the changed texts only: the others stay as stored.
				const stored = await Entry.findById(id).select("body").lean();
				const body: Record<string, unknown> = { ...stored?.body };
				if (rest.bodyOverview !== undefined)
					body.overview = rest.bodyOverview.trim() || undefined;
				if (rest.bodyUseCases !== undefined)
					body.useCases = rest.bodyUseCases.trim() || undefined;
				if (rest.bodyKeyFeatures !== undefined)
					body.keyFeatures = rest.bodyKeyFeatures.split("\n").map((s) => s.trim()).filter(Boolean);
				if (rest.bodyLimitations !== undefined)
					body.limitations = rest.bodyLimitations.trim() || undefined;
				if (rest.bodyGettingStarted !== undefined)
					body.gettingStarted = rest.bodyGettingStarted.trim() || undefined;
				patch.body = body;
			}
			await Entry.findByIdAndUpdate(id, { $set: patch });
			return { ok: true };
		} catch (err) {
			const message = err instanceof Error ? err.message : "Unknown error updating entry";
			return { ok: false, error: message };
		}
	});

export const archiveEntry = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const publishEntry = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const bulkPublishEntries = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const bulkArchiveEntries = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const hardDeleteEntry = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const bulkHardDeleteEntries = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const processEntryFn = createServerFn({ method: "POST" }).middleware([adminMiddleware])
	.inputValidator((data: { id: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { processEntryById } = await import("@updatenight/ai");
			return processEntryById(data.id);
		} catch (err) {
			return { ok: false, error: err instanceof Error ? err.message : "Process failed" };
		}
	});

export const bulkProcessEntriesFn = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

export const fetchEntryUpdateRequests = createServerFn({ method: "GET" }).middleware([adminMiddleware])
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

export const resolveUpdateRequest = createServerFn({ method: "POST" }).middleware([adminMiddleware])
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

const entriesApi: EntriesApi = {
	// processEntryById runs the AI before the server function answers.
	aiProcessing: "inline",
	archive: (id) => archiveEntry({ data: { id } }),
	bulkArchive: (ids) => bulkArchiveEntries({ data: { ids } }),
	bulkDelete: (ids) => bulkHardDeleteEntries({ data: { ids } }),
	bulkProcess: (ids) => bulkProcessEntriesFn({ data: { ids } }),
	bulkPublish: (ids) => bulkPublishEntries({ data: { ids } }),
	create: (input) => createEntry({ data: input }),
	fetchAll: (search) => fetchAdminEntries({ data: { search } }),
	// These server functions store the fields of tools, skills and MCP servers only.
	kinds: BASIC_ENTRY_KINDS,
	process: (id) => processEntryFn({ data: { id } }),
	publish: (id) => publishEntry({ data: { id } }),
	remove: (id) => hardDeleteEntry({ data: { id } }),
	update: (id, patch) => updateEntry({ data: { id, ...patch } }),
	updateRequests: {
		list: (entryId) => fetchEntryUpdateRequests({ data: { entryId } }),
		resolve: (id, status) => resolveUpdateRequest({ data: { id, status } }),
	},
};

function AdminEntries() {
	return <EntriesView api={entriesApi} />;
}
