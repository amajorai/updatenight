import { zValidator } from "@hono/zod-validator";
import { SPONSORSHIP_TIERS } from "@updatenight/config";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import { Hono } from "hono";
import { z } from "zod";
import { withComponentLibraries } from "../lib/component-libraries.ts";
import { componentMixPipeline } from "../lib/component-mix.ts";
import {
	ENTRY_BRAND_FIELDS,
	type EntryBrandRow,
	entryBrandsOf,
	toEntryBrand,
	withEntryBrandsFrom,
} from "../lib/entry-brands.ts";
import {
	buildEntryListFilter,
	buildEntryListPage,
	ENTRY_DETAIL_EXCLUDED_FIELDS,
	ENTRY_LIST_FIELDS,
	ENTRY_LIST_SORTS,
	type EntryListPage,
	entryListSort,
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

/** An entry of the list as the database answers it. */
type ListedEntry = Record<string, unknown> & {
	_id: unknown;
	brandId?: unknown;
};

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

/** How many photos of its components a library card shows. */
const LIBRARY_PREVIEW_SHOTS = 3;

/** A photo of one component's live demo, on the colour around it. */
export interface LibraryPreviewShot {
	background: string;
	name: string;
	url: string;
}

interface LibraryComponentStats {
	_id: unknown;
	count: number;
	shots?: LibraryPreviewShot[];
}

// The libraries of a page, each with the number of its published components
// and up to three photos of their live demos, so a library card shows its
// components instead of the library's share image.
async function withComponentCounts<T extends { _id: unknown }>(
	libraries: T[]
): Promise<
	Array<T & { componentCount: number; previewShots: LibraryPreviewShot[] }>
> {
	const { Entry } = await import("@updatenight/db");
	const stats = (await Entry.aggregate([
		{
			$match: {
				kind: "component",
				status: "published",
				parentLibraryId: { $in: libraries.map((item) => item._id) },
			},
		},
		{ $sort: { featured: -1, name: 1 } },
		{
			$group: {
				_id: "$parentLibraryId",
				count: { $sum: 1 },
				shots: {
					$push: {
						$cond: [
							{
								$and: [
									{ $eq: ["$componentPreview.type", "image"] },
									{ $gt: ["$componentPreview.background", null] },
								],
							},
							{
								background: "$componentPreview.background",
								name: "$name",
								url: "$componentPreview.url",
							},
							null,
						],
					},
				},
			},
		},
		{
			$project: {
				count: 1,
				shots: {
					$slice: [
						{ $filter: { input: "$shots", cond: { $ne: ["$$this", null] } } },
						LIBRARY_PREVIEW_SHOTS,
					],
				},
			},
		},
	])) as LibraryComponentStats[];
	const statsByLibraryId = new Map(
		stats.map((item) => [String(item._id), item])
	);
	return libraries.map((item) => {
		const found = statsByLibraryId.get(String(item._id));
		return {
			...item,
			componentCount: found?.count ?? 0,
			previewShots: found?.shots ?? [],
		};
	});
}

// A mixed list: only its component libraries get counts and photos.
async function withLibraryStats<T extends { _id: unknown; kind?: unknown }>(
	items: T[]
): Promise<T[]> {
	const libraries = items.filter((item) => item.kind === "component-library");
	if (libraries.length === 0) {
		return items;
	}
	const enriched = await withComponentCounts(libraries);
	const byId = new Map(enriched.map((item) => [String(item._id), item]));
	return items.map((item) => byId.get(String(item._id)) ?? item);
}

// One page of single components in the mixed order (see componentMixPipeline):
// the order comes from an aggregation over ids, the rows from one find.
async function mixedComponentPage(
	filter: Record<string, unknown>,
	page: EntryListPage,
	fields: "list" | "full"
): Promise<ListedEntry[]> {
	const { Entry } = await import("@updatenight/db");
	const order = (await Entry.aggregate(
		componentMixPipeline(filter, page)
	)) as Array<{ _id: unknown }>;
	if (order.length === 0) {
		return [];
	}
	const rowsQuery = Entry.find({ _id: { $in: order.map((row) => row._id) } });
	if (fields === "list") {
		rowsQuery.select(ENTRY_LIST_FIELDS);
	}
	const rows = (await rowsQuery.lean()) as ListedEntry[];
	const byId = new Map(rows.map((row) => [String(row._id), row]));
	return order.flatMap((row) => byId.get(String(row._id)) ?? []);
}

// One page of the list in a database order (see entryListSort).
async function sortedPage(
	filter: Record<string, unknown>,
	page: EntryListPage,
	fields: "list" | "full",
	order: Record<string, 1 | -1>
): Promise<ListedEntry[]> {
	const { Entry } = await import("@updatenight/db");
	const listQuery = Entry.find(filter)
		.sort(order)
		.skip(page.skip)
		.limit(page.limit);
	if (fields === "list") {
		listQuery.select(ENTRY_LIST_FIELDS);
	}
	return (await listQuery.lean()) as ListedEntry[];
}

entries.get(
	"/",
	zValidator(
		"query",
		z.object({
			kind: z.enum(CATALOG_ENTRY_KINDS).optional(),
			category: z.string().max(500).optional(),
			componentLibrarySlug: z.string().max(200).optional(),
			// Short alias of componentLibrarySlug: the components of one library.
			library: z.string().max(200).optional(),
			// A list without a kind leaves single components out unless this is true.
			includeComponents: z.enum(["true", "false"]).default("false"),
			pricing: z.string().max(50).optional(),
			// "real" keeps only entries with a real picture (no GitHub preview).
			picture: z.enum(["real"]).optional(),
			q: z.string().max(500).optional(),
			tags: z.string().max(500).optional(),
			page: z.coerce.number().int().min(1).max(1_000_000).default(1),
			limit: z.coerce.number().int().min(1).max(200).default(24),
			offset: z.coerce.number().int().min(0).max(1_000_000).optional(),
			fields: z.enum(["list", "full"]).default("list"),
			// "newest" in the catalog first, "updated" last changed first,
			// "stars" most GitHub stars first. "mix" takes turns between
			// libraries, pictured components first; only a list of single
			// components (kind=component) has it, every other list answers it
			// newest first.
			sort: z.enum([...ENTRY_LIST_SORTS, "mix"]).default("newest"),
			withTotal: z.enum(["true", "false"]).default("true"),
		})
	),
	async (c) => {
		const params = c.req.valid("query");
		const { kind } = params;
		const librarySlug = params.componentLibrarySlug ?? params.library;
		const { Entry } = await import("@updatenight/db");
		const filter = buildEntryListFilter({
			category: params.category,
			componentLibrarySlug: librarySlug,
			hideComponents: params.includeComponents !== "true",
			kind: params.kind,
			picture: params.picture,
			pricing: params.pricing,
			q: params.q,
			tags: params.tags,
		});
		const page = buildEntryListPage(params);
		const mixed = params.sort === "mix" && kind === "component";
		const order = entryListSort(
			params.sort === "mix" ? "newest" : params.sort,
			kind
		);
		const [items, total, sponsored] = await Promise.all([
			mixed
				? mixedComponentPage(filter, page, params.fields)
				: sortedPage(filter, page, params.fields, order),
			params.withTotal === "true" ? Entry.countDocuments(filter) : undefined,
			categorySponsors(kind, page.skip === 0),
		]);
		const pages =
			total === undefined ? undefined : Math.ceil(total / page.limit);
		let listed = items;
		if (kind === "component-library") {
			listed = await withComponentCounts(items);
		} else if (kind === "component" && !librarySlug) {
			// A list across libraries names the library of each component.
			listed = await withComponentLibraries(items);
		} else if (!kind) {
			listed = await withLibraryStats(items);
		}
		// The makers of the page and of its sponsors, in one publisher query.
		const makers = await entryBrandsOf([...items, ...sponsored]);
		return c.json({
			items: withEntryBrandsFrom(listed, makers),
			sponsored: withEntryBrandsFrom(sponsored, makers),
			total,
			page: page.page,
			limit: page.limit,
			offset: page.offset,
			pages,
		});
	}
);

entries.get("/:kind/:slug", async (c) => {
	const { kind, slug } = c.req.param();
	const { Brand, Entry } = await import("@updatenight/db");
	const entry = await Entry.findOne({ kind, slug, status: "published" })
		.select(ENTRY_DETAIL_EXCLUDED_FIELDS)
		.lean();
	if (!entry) {
		return c.json({ error: "Not found" }, 404);
	}
	const { brandId } = entry as { brandId?: unknown };
	const maker = brandId
		? ((await Brand.findById(brandId)
				.select(ENTRY_BRAND_FIELDS)
				.lean()) as EntryBrandRow | null)
		: null;
	// The same shape of a maker as in the lists; null when there is none.
	const brand = maker ? toEntryBrand(maker) : null;
	if (kind === "component-library") {
		const components = await publishedLibraryComponents(
			(entry as { _id: unknown })._id
		);
		return c.json({
			...entry,
			brand,
			componentCount: components.length,
			components,
		});
	}
	return c.json({ ...entry, brand });
});

/** The most components a library detail response lists. */
const LIBRARY_DETAIL_COMPONENT_LIMIT = 400;

/** Card fields of the published components of one library, by name. */
async function publishedLibraryComponents(
	libraryId: unknown
): Promise<Record<string, unknown>[]> {
	const { Entry } = await import("@updatenight/db");
	const rows = (await Entry.find({
		kind: "component",
		parentLibraryId: libraryId,
		status: "published",
	})
		.select(
			"name componentSlug tagline componentPreview ogImage installSnippet docsUrl tags"
		)
		.sort({ name: 1 })
		.limit(LIBRARY_DETAIL_COMPONENT_LIMIT)
		.lean()) as Record<string, unknown>[];
	return rows.map((row) => ({
		name: row.name,
		slug: row.componentSlug,
		tagline: row.tagline ?? "",
		preview: row.componentPreview ?? null,
		image: row.ogImage ?? null,
		installSnippet: row.installSnippet ?? null,
		docsUrl: row.docsUrl ?? null,
		block: Array.isArray(row.tags) && row.tags.includes("block"),
	}));
}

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
