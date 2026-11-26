import { zValidator } from "@hono/zod-validator";
import { UPDATE_REQUEST_REASONS } from "@updatenight/types";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import { Hono } from "hono";
import { z } from "zod";
import {
	buildEntryListFilter,
	buildEntryListPage,
} from "../lib/entry-list-query.ts";
import type { AppEnv } from "../types.ts";

const entries = new Hono<AppEnv>();

entries.get(
	"/",
	zValidator(
		"query",
		z.object({
			kind: z.enum(CATALOG_ENTRY_KINDS).optional(),
			category: z.string().max(500).optional(),
			componentLibrarySlug: z.string().max(200).optional(),
			pricing: z.string().max(50).optional(),
			q: z.string().max(500).optional(),
			tags: z.string().max(500).optional(),
			page: z.coerce.number().int().min(1).max(1_000_000).default(1),
			limit: z.coerce.number().int().min(1).max(200).default(24),
			offset: z.coerce.number().int().min(0).max(1_000_000).optional(),
		})
	),
	async (c) => {
		const params = c.req.valid("query");
		const { kind } = params;
		const { Entry } = await import("@updatenight/db");
		const filter = buildEntryListFilter(params);
		const page = buildEntryListPage(params);
		const [items, total] = await Promise.all([
			Entry.find(filter)
				.sort({ publishedAt: -1 })
				.skip(page.skip)
				.limit(page.limit)
				.lean(),
			Entry.countDocuments(filter),
		]);
		if (kind === "component-library") {
			const componentCounts = await Entry.aggregate([
				{
					$match: {
						kind: "component",
						status: "published",
						parentLibraryId: { $in: items.map((item) => item._id) },
					},
				},
				{ $group: { _id: "$parentLibraryId", count: { $sum: 1 } } },
			]);
			const countsByLibraryId = new Map(
				componentCounts.map((item: { _id: unknown; count: number }) => [
					String(item._id),
					item.count,
				])
			);
			return c.json({
				items: items.map((item) => ({
					...item,
					componentCount: countsByLibraryId.get(String(item._id)) ?? 0,
				})),
				total,
				page: page.page,
				limit: page.limit,
				offset: page.offset,
				pages: Math.ceil(total / page.limit),
			});
		}

		return c.json({
			items,
			total,
			page: page.page,
			limit: page.limit,
			offset: page.offset,
			pages: Math.ceil(total / page.limit),
		});
	}
);

entries.get("/:kind/:slug", async (c) => {
	const { kind, slug } = c.req.param();
	const { Entry } = await import("@updatenight/db");
	const entry = await Entry.findOne({ kind, slug, status: "published" }).lean();
	if (!entry) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json(entry);
});

entries.get("/:kind/:slug/files", async (c) => {
	const { kind, slug } = c.req.param();
	const { Entry, EntryFileBundle } = await import("@updatenight/db");
	const entry = await Entry.findOne({ kind, slug, status: "published" })
		.select("_id")
		.lean();
	const entryRow = Array.isArray(entry) ? entry[0] : entry;
	const entryId = entryRow?._id;
	if (entryId === undefined || entryId === null) {
		return c.json({ error: "Not found" }, 404);
	}

	const fileBundle = await EntryFileBundle.findOne({ entryId: String(entryId) })
		.select("files integrationPlan")
		.lean();
	if (!fileBundle || fileBundle.files.length === 0) {
		return c.json({ error: "No installable files" }, 404);
	}

	return c.json({
		files: fileBundle.files,
		integrationPlan: fileBundle.integrationPlan,
	});
});

entries.get("/component/:librarySlug/:componentSlug", async (c) => {
	const { librarySlug, componentSlug } = c.req.param();
	const { Entry } = await import("@updatenight/db");
	const [library] = await Entry.find({
		kind: "component-library",
		slug: librarySlug,
		status: "published",
	})
		.select("_id")
		.limit(1)
		.lean();

	if (!library) {
		return c.json({ error: "Not found" }, 404);
	}

	const [entry] = await Entry.find({
		kind: "component",
		parentLibraryId: library._id,
		componentSlug,
		status: "published",
	})
		.limit(1)
		.lean();
	if (!entry) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json({ ...entry, componentLibrarySlug: librarySlug });
});

entries.post(
	"/lookup",
	zValidator("json", z.object({ urls: z.array(z.string()).max(30) })),
	async (c) => {
		const { urls } = c.req.valid("json");
		const { Entry } = await import("@updatenight/db");
		const items = await Entry.find(
			{ homepageUrl: { $in: urls }, status: "published" },
			{
				_id: 1,
				kind: 1,
				slug: 1,
				name: 1,
				tagline: 1,
				categories: 1,
				homepageUrl: 1,
				ogImage: 1,
			}
		).lean();
		return c.json({ items });
	}
);

entries.post("/:kind/:slug/view", async (c) => {
	const { kind, slug } = c.req.param();
	const { Entry, View } = await import("@updatenight/db");
	const entry = (await Entry.findOne({ kind, slug }).select("_id").lean()) as {
		_id: { toString(): string };
	} | null;
	if (!entry) {
		return c.json({ error: "Not found" }, 404);
	}
	const entryId = entry._id.toString();

	const ip =
		c.req.header("x-forwarded-for")?.split(",")[0].trim() ||
		c.req.header("x-real-ip") ||
		"unknown";
	const { createHash } = await import("node:crypto");
	const ipHash = createHash("sha256")
		.update(`${ip}:updatenight`)
		.digest("hex")
		.slice(0, 16);

	const user = c.get("user") as { id: string } | null;
	const userId = user?.id ?? null;

	// Unique = one count per account (when logged in) or per IP, for the
	// lifetime of the retained view history. Refreshing never inflates it,
	// unlike viewCount which increments on every hit.
	const dedupFilter = userId ? { entryId, userId } : { entryId, ipHash };

	const priorView = await View.findOne(dedupFilter).select("_id").lean();
	const isUnique = !priorView;

	await View.create({ entryId, userId, ipHash });
	await Entry.findByIdAndUpdate(entryId, {
		$inc: {
			viewCount: 1,
			...(isUnique ? { uniqueViewCount: 1 } : {}),
		},
	});

	return c.json({ ok: true });
});

entries.post(
	"/:kind/:slug/update-requests",
	zValidator(
		"json",
		z.object({
			reasons: z.array(z.enum(UPDATE_REQUEST_REASONS)).min(1),
			comment: z.string().max(2000).optional(),
		})
	),
	async (c) => {
		const { kind, slug } = c.req.param();
		const { Entry, UpdateRequest } = await import("@updatenight/db");
		const entry = (await Entry.findOne({ kind, slug, status: "published" })
			.select("_id")
			.lean()) as { _id: { toString(): string } } | null;
		if (!entry) {
			return c.json({ error: "Not found" }, 404);
		}
		const body = c.req.valid("json");
		await UpdateRequest.create({
			entryId: entry._id.toString(),
			reasons: body.reasons,
			comment: body.comment?.trim() || undefined,
		});
		return c.json({ ok: true }, 201);
	}
);

export { entries };
