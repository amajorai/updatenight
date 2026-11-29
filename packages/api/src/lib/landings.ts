import {
	alternativesPath,
	categoryFromName,
	categoryLandingPath,
	countAlternatives,
	isAlternativesIndexable,
	isCategoryLandingIndexable,
	LANDING_KINDS,
	type LandingCategory,
	type LandingKind,
} from "@updatenight/types/landings";

/**
 * Data of the programmatic landing pages, built from published entries only.
 * The route loads the rows; everything here is pure so it can be tested
 * without a database.
 */

/** The most entries a category landing lists. */
export const CATEGORY_LANDING_LIMIT = 60;
/** The most publishers, related categories and newest entries it names. */
export const CATEGORY_LANDING_TOP = 5;
export const CATEGORY_LANDING_RELATED = 8;
export const CATEGORY_LANDING_NEWEST = 3;

/** Fields a category landing reads of each entry. */
export const CATEGORY_LANDING_FIELDS =
	"kind slug name tagline pricing repoUrl brandId categories tags publishedAt uniqueViewCount";

export interface LandingEntryRow {
	_id?: unknown;
	brandId?: unknown;
	categories?: string[] | null;
	kind?: string;
	name?: string;
	pricing?: string;
	publishedAt?: Date | string | null;
	repoUrl?: string | null;
	slug?: string;
	tagline?: string | null;
	tags?: string[] | null;
	uniqueViewCount?: number | null;
}

export interface LandingBrandRow {
	_id: unknown;
	name?: string;
	slug?: string;
}

export interface LandingEntry {
	categories: string[];
	name: string;
	openSource: boolean;
	pricing: string;
	publishedAt: string | null;
	publisher: { name: string; slug: string } | null;
	slug: string;
	tagline: string;
}

export interface LandingCount {
	count: number;
	name: string;
	slug: string;
}

export interface CategoryLanding {
	category: LandingCategory;
	count: number;
	indexable: boolean;
	items: LandingEntry[];
	kind: LandingKind;
	kindTotal: number;
	newest: { name: string; publishedAt: string; slug: string }[];
	publishers: LandingCount[];
	related: LandingCount[];
}

function timeOf(value: Date | string | null | undefined): number {
	if (!value) {
		return 0;
	}
	const time = new Date(value).getTime();
	return Number.isNaN(time) ? 0 : time;
}

function isoOf(value: Date | string | null | undefined): string | null {
	const time = timeOf(value);
	return time ? new Date(time).toISOString() : null;
}

function compareCounts(a: LandingCount, b: LandingCount): number {
	return b.count - a.count || a.name.localeCompare(b.name);
}

/**
 * Ranked order of a category landing: most unique views first, then newest,
 * then by slug, so two loads of the same data give the same order.
 */
export function rankLandingRows<T extends LandingEntryRow>(rows: T[]): T[] {
	return [...rows].sort(
		(a, b) =>
			(b.uniqueViewCount ?? 0) - (a.uniqueViewCount ?? 0) ||
			timeOf(b.publishedAt) - timeOf(a.publishedAt) ||
			String(a.slug).localeCompare(String(b.slug))
	);
}

/**
 * The category landing of one kind from the published rows of that
 * category, the brands those rows point at and the number of published
 * entries of the kind.
 */
export function buildCategoryLanding(input: {
	brands: LandingBrandRow[];
	category: LandingCategory;
	kind: LandingKind;
	kindTotal: number;
	rows: LandingEntryRow[];
}): CategoryLanding {
	const rows = input.rows.filter(
		(row) =>
			typeof row.slug === "string" &&
			typeof row.name === "string" &&
			(row.categories ?? []).includes(input.category.name)
	);
	const brands = new Map(
		input.brands
			.filter((brand) => brand.name && brand.slug)
			.map((brand) => [
				String(brand._id),
				{ name: brand.name as string, slug: brand.slug as string },
			])
	);
	const publisherOf = (row: LandingEntryRow) =>
		row.brandId ? (brands.get(String(row.brandId)) ?? null) : null;

	const publisherCounts = new Map<string, LandingCount>();
	const relatedCounts = new Map<string, LandingCount>();
	for (const row of rows) {
		const publisher = publisherOf(row);
		if (publisher) {
			const current = publisherCounts.get(publisher.slug) ?? {
				...publisher,
				count: 0,
			};
			current.count += 1;
			publisherCounts.set(publisher.slug, current);
		}
		for (const name of new Set(row.categories ?? [])) {
			const other = categoryFromName(name);
			if (!other || other.name === input.category.name) {
				continue;
			}
			const current = relatedCounts.get(other.slug) ?? { ...other, count: 0 };
			current.count += 1;
			relatedCounts.set(other.slug, current);
		}
	}

	const newest = rows
		.filter((row) => timeOf(row.publishedAt) > 0)
		.sort(
			(a, b) =>
				timeOf(b.publishedAt) - timeOf(a.publishedAt) ||
				String(a.slug).localeCompare(String(b.slug))
		)
		.slice(0, CATEGORY_LANDING_NEWEST)
		.map((row) => ({
			name: row.name as string,
			slug: row.slug as string,
			publishedAt: isoOf(row.publishedAt) as string,
		}));

	const items = rankLandingRows(rows)
		.slice(0, CATEGORY_LANDING_LIMIT)
		.map((row) => ({
			slug: row.slug as string,
			name: row.name as string,
			tagline: row.tagline ?? "",
			pricing: row.pricing ?? "unknown",
			openSource: row.pricing === "open-source",
			categories: (row.categories ?? []).filter((name) =>
				Boolean(categoryFromName(name))
			),
			publishedAt: isoOf(row.publishedAt),
			publisher: publisherOf(row),
		}));

	return {
		kind: input.kind,
		category: input.category,
		count: rows.length,
		kindTotal: input.kindTotal,
		indexable: isCategoryLandingIndexable(rows.length, input.kindTotal),
		items,
		newest,
		publishers: [...publisherCounts.values()]
			.sort(compareCounts)
			.slice(0, CATEGORY_LANDING_TOP),
		related: [...relatedCounts.values()]
			.sort(compareCounts)
			.slice(0, CATEGORY_LANDING_RELATED),
	};
}

export interface LandingSitemapPath {
	lastmod?: string;
	path: string;
	priority: string;
}

/** Fields the landing sitemap reads of each entry. */
export const LANDING_SITEMAP_FIELDS = "kind slug categories publishedAt";

/**
 * Index-worthy landing pages of the whole catalog: category landings that
 * pass the thin page rule (lastmod is the newest entry in them) and the
 * alternatives pages of entries with enough real alternatives (no lastmod,
 * since no single date stands for the page). Sorted by path.
 */
export function landingSitemapPaths(
	rows: LandingEntryRow[]
): LandingSitemapPath[] {
	const kindRows = rows.filter(
		(row): row is LandingEntryRow & { kind: LandingKind; slug: string } =>
			typeof row.slug === "string" &&
			(LANDING_KINDS as readonly string[]).includes(String(row.kind))
	);
	const kindTotals = new Map<string, number>();
	const categories = new Map<
		string,
		{ count: number; kind: LandingKind; newest: number; slug: string }
	>();
	for (const row of kindRows) {
		kindTotals.set(row.kind, (kindTotals.get(row.kind) ?? 0) + 1);
		for (const name of new Set(row.categories ?? [])) {
			const category = categoryFromName(name);
			if (!category) {
				continue;
			}
			const key = `${row.kind}/${category.slug}`;
			const current = categories.get(key) ?? {
				kind: row.kind,
				slug: category.slug,
				count: 0,
				newest: 0,
			};
			current.count += 1;
			current.newest = Math.max(current.newest, timeOf(row.publishedAt));
			categories.set(key, current);
		}
	}

	const paths: LandingSitemapPath[] = [];
	for (const category of categories.values()) {
		if (
			isCategoryLandingIndexable(
				category.count,
				kindTotals.get(category.kind) ?? 0
			)
		) {
			paths.push({
				path: categoryLandingPath(category.kind, category.slug),
				priority: "0.7",
				...(category.newest
					? { lastmod: new Date(category.newest).toISOString() }
					: {}),
			});
		}
	}
	const alternatives = countAlternatives(
		kindRows.map((row) => ({
			kind: row.kind,
			slug: row.slug,
			categories: row.categories ?? [],
		}))
	);
	for (const row of kindRows) {
		if (
			isAlternativesIndexable(alternatives.get(`${row.kind}/${row.slug}`) ?? 0)
		) {
			paths.push({
				path: alternativesPath(row.kind, row.slug),
				priority: "0.5",
			});
		}
	}
	const unique = new Map(paths.map((item) => [item.path, item]));
	return [...unique.values()].sort((a, b) => a.path.localeCompare(b.path));
}
