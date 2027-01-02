import { zValidator } from "@hono/zod-validator";
import { isObjectId } from "@updatenight/db/object-id";
import { comparisonReadings } from "@updatenight/types/landing-compare";
import { categoryFromSlug, LANDING_KINDS } from "@updatenight/types/landings";
import { Hono } from "hono";
import { z } from "zod";
import { buildCategoryLanding } from "../lib/landing-category.ts";
import {
	buildComparison,
	COMPARE_FIELDS,
	type CompareRow,
	pickComparison,
} from "../lib/landing-compare.ts";
import {
	LANDING_SITEMAP_FIELDS,
	landingOverview,
	landingSitemapPaths,
} from "../lib/landing-sitemap.ts";
import {
	ALTERNATIVES_FIELDS,
	buildAlternativesLanding,
	CATEGORY_LANDING_FIELDS,
	LANDING_BRAND_FIELDS,
	type LandingBrandRow,
	type LandingEntryRow,
	pickAlternatives,
} from "../lib/landings.ts";
import { withOutlets } from "../lib/news-outlets.ts";
import { brandsOfRows } from "../lib/row-brands.ts";
import type { AppEnv } from "../types.ts";

/**
 * Public data of the programmatic landing pages of the web host: category
 * landings, alternatives, comparisons, the list of index-worthy landing pages
 * and the news that mention an entry. Published content only, the same for every visitor.
 */
const landings = new Hono<AppEnv>();

const LANDING_CACHE_CONTROL = "public, max-age=300, s-maxage=300";
/** Answers that read the whole catalog. */
const CATALOG_CACHE_CONTROL = "public, max-age=3600, s-maxage=3600";

/** A pair with more "-vs-" in it than any two slugs have is no address. */
const COMPARE_SLUGS_MAX = 8;

/** The most related news an entry page lists. */
export const ENTRY_NEWS_LIMIT = 5;

/** Every brand the rows belong to, each brand once, as a card shows it. */
function landingBrands(
	rows: readonly LandingEntryRow[]
): Promise<LandingBrandRow[]> {
	return brandsOfRows<LandingBrandRow>(rows, LANDING_BRAND_FIELDS);
}

// GET /landings/category?kind=tool&category=ai-agents
landings.get(
	"/category",
	zValidator(
		"query",
		z.object({
			kind: z.enum(LANDING_KINDS),
			category: z.string().min(1).max(100),
		})
	),
	async (c) => {
		const { kind, category: slug } = c.req.valid("query");
		const category = categoryFromSlug(slug);
		if (!category) {
			return c.json({ error: "Not found" }, 404);
		}
		const { Entry } = await import("@updatenight/db");
		const [kindTotal, found] = await Promise.all([
			Entry.countDocuments({ status: "published", kind }),
			Entry.find({ status: "published", kind, categories: category.name })
				.select(CATEGORY_LANDING_FIELDS)
				.lean(),
		]);
		const rows = found as unknown as LandingEntryRow[];
		const brands = await landingBrands(rows);
		c.header("Cache-Control", LANDING_CACHE_CONTROL);
		return c.json(
			buildCategoryLanding({ kind, category, kindTotal, rows, brands })
		);
	}
);

/**
 * The most rows an alternatives page ranks. Well above the size of a kind:
 * the sitemap counts over every entry, and both must give the same count.
 */
const ALTERNATIVES_SCAN_LIMIT = 10_000;

// GET /landings/alternatives?kind=tool&slug=cursor
landings.get(
	"/alternatives",
	zValidator(
		"query",
		z.object({
			kind: z.enum(LANDING_KINDS),
			slug: z.string().min(1).max(200),
		})
	),
	async (c) => {
		const { kind, slug } = c.req.valid("query");
		const { Entry } = await import("@updatenight/db");
		const entry = (await Entry.findOne({ kind, slug, status: "published" })
			.select(ALTERNATIVES_FIELDS)
			.lean()) as unknown as LandingEntryRow | null;
		if (!entry) {
			return c.json({ error: "Not found" }, 404);
		}
		const categories = (entry.categories ?? []).filter(
			(name) => typeof name === "string"
		);
		const rows =
			categories.length > 0
				? ((await Entry.find({
						status: "published",
						kind,
						categories: { $in: categories },
						slug: { $ne: slug },
					})
						.select(ALTERNATIVES_FIELDS)
						.sort({ publishedAt: -1, _id: 1 })
						.limit(ALTERNATIVES_SCAN_LIMIT)
						.lean()) as unknown as LandingEntryRow[])
				: [];
		const picked = pickAlternatives(entry, kind, rows);
		const brands = await landingBrands([
			entry,
			...picked.shown.map((item) => item.candidate),
			...picked.similar,
		]);
		c.header("Cache-Control", LANDING_CACHE_CONTROL);
		return c.json(buildAlternativesLanding({ brands, entry, kind, picked }));
	}
);

// GET /landings/compare?pair=affine-vs-appflowy: two tools side by side.
landings.get(
	"/compare",
	zValidator("query", z.object({ pair: z.string().min(1).max(400) })),
	async (c) => {
		const { pair } = c.req.valid("query");
		const slugs = [...new Set(comparisonReadings(pair).flat())];
		if (slugs.length === 0 || slugs.length > COMPARE_SLUGS_MAX) {
			return c.json({ error: "Not found" }, 404);
		}
		const { Entry } = await import("@updatenight/db");
		const found = (await Entry.find({
			status: "published",
			kind: "tool",
			slug: { $in: slugs },
		})
			.select(COMPARE_FIELDS)
			.lean()) as unknown as CompareRow[];
		const rows = pickComparison(pair, found);
		if (!rows) {
			return c.json({ error: "Not found" }, 404);
		}
		c.header("Cache-Control", LANDING_CACHE_CONTROL);
		return c.json(buildComparison(rows, await landingBrands(rows)));
	}
);

/** Every published entry of the landing kinds, with what the rules read. */
async function catalogForLandings(): Promise<LandingEntryRow[]> {
	const { Entry } = await import("@updatenight/db");
	return (await Entry.find({
		status: "published",
		kind: { $in: [...LANDING_KINDS] },
	})
		.select(LANDING_SITEMAP_FIELDS)
		.lean()) as unknown as LandingEntryRow[];
}

// GET /landings/sitemap: the index-worthy landing pages.
landings.get("/sitemap", async (c) => {
	const rows = await catalogForLandings();
	c.header("Cache-Control", CATALOG_CACHE_CONTROL);
	return c.json({ items: landingSitemapPaths(rows) });
});

// GET /landings/overview: what those pages hold, for llms.txt and /compare.
landings.get("/overview", async (c) => {
	const rows = await catalogForLandings();
	c.header("Cache-Control", CATALOG_CACHE_CONTROL);
	return c.json(landingOverview(rows));
});

// GET /landings/entry-news/:entryId: published news that name the entry.
landings.get("/entry-news/:entryId", async (c) => {
	const { entryId } = c.req.param();
	if (!isObjectId(entryId)) {
		return c.json({ error: "Not found" }, 404);
	}
	const { News } = await import("@updatenight/db");
	// brandId is read for the outlet only: the answer carries the outlet's
	// profile in its place, as the news list does.
	const stories = (await News.find({
		status: "published",
		relatedEntries: entryId,
	})
		.select("title sourceUrl sourceName postedAt brandId")
		.sort({ postedAt: -1, _id: -1 })
		.limit(ENTRY_NEWS_LIMIT)
		.lean()) as Record<string, unknown>[];
	c.header("Cache-Control", LANDING_CACHE_CONTROL);
	return c.json({ items: await withOutlets(stories) });
});

export { landings };
