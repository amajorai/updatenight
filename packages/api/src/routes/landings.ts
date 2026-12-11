import { zValidator } from "@hono/zod-validator";
import { isObjectId } from "@updatenight/db/object-id";
import {
	ALTERNATIVES_LIMIT,
	categoryFromSlug,
	LANDING_KINDS,
	selectAlternatives,
} from "@updatenight/types/landings";
import { Hono } from "hono";
import { z } from "zod";
import {
	ALTERNATIVES_FIELDS,
	buildAlternativesLanding,
	buildCategoryLanding,
	CATEGORY_LANDING_FIELDS,
	LANDING_BRAND_FIELDS,
	LANDING_SITEMAP_FIELDS,
	type LandingBrandRow,
	type LandingEntryRow,
	landingSitemapPaths,
} from "../lib/landings.ts";
import { withOutlets } from "../lib/news-outlets.ts";
import { brandsOfRows } from "../lib/row-brands.ts";
import type { AppEnv } from "../types.ts";

/**
 * Public data of the programmatic landing pages of the web host: category
 * landings, the sitemap list of index-worthy landing pages and the news that
 * mention an entry. Published content only, the same for every visitor.
 */
const landings = new Hono<AppEnv>();

const LANDING_CACHE_CONTROL = "public, max-age=300, s-maxage=300";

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

/** The most rows an alternatives page ranks; far more than it lists. */
const ALTERNATIVES_SCAN_LIMIT = 2000;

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
		const shown = selectAlternatives(
			{ ...entry, kind },
			rows,
			ALTERNATIVES_LIMIT
		);
		const brands = await landingBrands([entry, ...shown]);
		c.header("Cache-Control", LANDING_CACHE_CONTROL);
		return c.json(buildAlternativesLanding({ kind, entry, rows, brands }));
	}
);

// GET /landings/sitemap: index-worthy category landings and alternatives pages.
landings.get("/sitemap", async (c) => {
	const { Entry } = await import("@updatenight/db");
	const rows = (await Entry.find({
		status: "published",
		kind: { $in: [...LANDING_KINDS] },
	})
		.select(LANDING_SITEMAP_FIELDS)
		.lean()) as unknown as LandingEntryRow[];
	c.header("Cache-Control", "public, max-age=3600, s-maxage=3600");
	return c.json({ items: landingSitemapPaths(rows) });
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
