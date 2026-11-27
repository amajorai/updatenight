import { zValidator } from "@hono/zod-validator";
import { SPONSORSHIP_TIERS } from "@updatenight/config";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import { Hono } from "hono";
import { z } from "zod";
import {
	buildEntryListFilter,
	buildEntryListPage,
} from "../lib/entry-list-query.ts";
import {
	PublicWriteLimitError,
	publicWriteIdentity,
	recordPublicView,
	submitPublicUpdate,
	updateRequestInput,
} from "../lib/public-writes.ts";
import type { AppEnv } from "../types.ts";

const entries = new Hono<AppEnv>();

const SPONSORED_LABEL = "Sponsored";

// The category sponsors of a kind that run right now, for the first page of
// the list of that kind. They are a list of their own: the organic query, its
// order and its total are not touched, and a sponsored entry keeps its
// ordinary place in the organic results as well.
async function categorySponsors(
	kind: string | undefined,
	firstPage: boolean
): Promise<Record<string, unknown>[]> {
	if (!(kind && firstPage)) {
		return [];
	}
	const { Entry } = await import("@updatenight/db");
	const rows = (await Entry.find({
		kind,
		status: "published",
		categorySponsorUntil: { $gt: new Date() },
	})
		.sort({ categorySponsorUntil: 1, _id: 1 })
		.limit(SPONSORSHIP_TIERS.starter.maxSlots)
		.lean()) as Record<string, unknown>[];
	return rows.map((row) => ({
		...row,
		sponsored: true,
		sponsorLabel: SPONSORED_LABEL,
	}));
}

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
		const [items, total, sponsored] = await Promise.all([
			Entry.find(filter)
				.sort({ publishedAt: -1 })
				.skip(page.skip)
				.limit(page.limit)
				.lean(),
			Entry.countDocuments(filter),
			categorySponsors(kind, page.skip === 0),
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
				sponsored,
				total,
				page: page.page,
				limit: page.limit,
				offset: page.offset,
				pages: Math.ceil(total / page.limit),
			});
		}

		return c.json({
			items,
			sponsored,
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
	const { Entry } = await import("@updatenight/db");
	const entry = await Entry.findOne({ kind, slug, status: "published" }).select(
		"_id"
	);
	if (!entry) {
		return c.json({ error: "Not found" }, 404);
	}
	const user = c.get("user") as { id: string } | null;
	try {
		await recordPublicView(
			String(entry._id),
			publicWriteIdentity(c.req.raw.headers, user?.id),
			user?.id
		);
		return c.json({ ok: true });
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return c.json({ error: error.message }, 429);
		}
		throw error;
	}
});

entries.post(
	"/:kind/:slug/update-requests",
	zValidator("json", updateRequestInput.omit({ entryId: true })),
	async (c) => {
		const { kind, slug } = c.req.param();
		const { Entry } = await import("@updatenight/db");
		const entry = await Entry.findOne({
			kind,
			slug,
			status: "published",
		}).select("_id");
		if (!entry) {
			return c.json({ error: "Not found" }, 404);
		}
		const user = c.get("user") as { id: string } | null;
		try {
			await submitPublicUpdate(
				{ ...c.req.valid("json"), entryId: String(entry._id) },
				publicWriteIdentity(c.req.raw.headers, user?.id)
			);
			return c.json({ ok: true }, 201);
		} catch (error) {
			if (error instanceof PublicWriteLimitError) {
				return c.json({ error: error.message }, 429);
			}
			throw error;
		}
	}
);

export { entries };
