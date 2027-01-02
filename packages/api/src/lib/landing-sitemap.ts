import {
	COMPARISONS_PATH,
	comparisonPath,
	selectComparisons,
} from "@updatenight/types/landing-compare";
import {
	alternativesKey,
	alternativesPath,
	categoryFromName,
	categoryLandingPath,
	countAlternatives,
	isAlternativesIndexable,
	isCategoryLandingIndexable,
	isLandingKind,
	type LandingKind,
} from "@updatenight/types/landings";
import { factsDate, type LandingEntryRow, timeOf } from "./landings.ts";

/**
 * The index-worthy landing pages of the whole catalog: which categories,
 * alternatives pages and comparisons pass the shared thin page rules. The
 * sitemap, the list of comparisons and llms.txt all read this one answer.
 */

/** Fields the landing sitemap and the overview read of each entry. */
export const LANDING_SITEMAP_FIELDS =
	"kind slug name tagline tags categories publishedAt pricing brandId github.stars github.pushedAt github.starsCheckedAt";

/** The most alternatives pages the overview names: the best known ones. */
export const OVERVIEW_ALTERNATIVES_LIMIT = 100;

export interface LandingSitemapPath {
	lastmod?: string;
	path: string;
	priority: string;
}

type CatalogRow = LandingEntryRow & { kind: LandingKind; slug: string };

interface CategoryPage {
	count: number;
	kind: LandingKind;
	name: string;
	newest: number;
	slug: string;
}

function catalogRows(rows: LandingEntryRow[]): CatalogRow[] {
	return rows.filter(
		(row): row is CatalogRow =>
			typeof row.slug === "string" && isLandingKind(String(row.kind))
	);
}

function kindTotals(rows: CatalogRow[]): Record<LandingKind, number> {
	const totals = { mcp: 0, skill: 0, tool: 0 };
	for (const row of rows) {
		totals[row.kind] += 1;
	}
	return totals;
}

/** The category landings that pass the thin page rule. */
function categoryPages(rows: CatalogRow[]): CategoryPage[] {
	const totals = kindTotals(rows);
	const pages = new Map<string, CategoryPage>();
	for (const row of rows) {
		for (const name of new Set(row.categories ?? [])) {
			const category = categoryFromName(name);
			if (!category) {
				continue;
			}
			const key = `${row.kind}/${category.slug}`;
			const page = pages.get(key) ?? {
				...category,
				count: 0,
				kind: row.kind,
				newest: 0,
			};
			page.count += 1;
			page.newest = Math.max(page.newest, timeOf(row.publishedAt));
			pages.set(key, page);
		}
	}
	return [...pages.values()].filter((page) =>
		isCategoryLandingIndexable(page.count, totals[page.kind])
	);
}

/** The alternatives pages that pass the thin page rule, with their counts. */
function alternativesPages(rows: CatalogRow[]) {
	const counts = countAlternatives(rows);
	return rows
		.map((row) => ({ count: counts.get(alternativesKey(row)) ?? 0, row }))
		.filter((page) => isAlternativesIndexable(page.count));
}

/**
 * Paths for the sitemap, sorted. The lastmod of a category is its newest
 * entry; the other pages have none, since no single date stands for them.
 */
export function landingSitemapPaths(
	input: LandingEntryRow[]
): LandingSitemapPath[] {
	const rows = catalogRows(input);
	const comparisons = selectComparisons(rows);
	const paths: LandingSitemapPath[] = [
		...categoryPages(rows).map((page) => ({
			path: categoryLandingPath(page.kind, page.slug),
			priority: "0.7",
			...(page.newest ? { lastmod: new Date(page.newest).toISOString() } : {}),
		})),
		...alternativesPages(rows).map(({ row }) => ({
			path: alternativesPath(row.kind, row.slug),
			priority: "0.5",
		})),
		...(comparisons.length > 0
			? [{ path: COMPARISONS_PATH, priority: "0.6" }]
			: []),
		...comparisons.map(({ pair }) => ({
			path: comparisonPath(pair),
			priority: "0.6",
		})),
	];
	const unique = new Map(paths.map((item) => [item.path, item]));
	return [...unique.values()].sort((a, b) => a.path.localeCompare(b.path));
}

export interface LandingOverview {
	alternatives: {
		count: number;
		kind: LandingKind;
		name: string;
		slug: string;
	}[];
	/** All indexed alternatives pages, also the ones not named above. */
	alternativesTotal: number;
	categories: {
		count: number;
		kind: LandingKind;
		name: string;
		slug: string;
	}[];
	comparisons: {
		a: { name: string; slug: string };
		b: { name: string; slug: string };
		pair: string;
	}[];
	totals: Record<LandingKind, number>;
	updatedAt: string | null;
}

function nameOf(row: LandingEntryRow) {
	return { name: row.name ?? String(row.slug), slug: String(row.slug) };
}

/** What the landing pages hold, for the list of comparisons and llms.txt. */
export function landingOverview(input: LandingEntryRow[]): LandingOverview {
	const rows = catalogRows(input);
	const alternatives = alternativesPages(rows);
	return {
		alternatives: alternatives
			.toSorted(
				(a, b) =>
					(b.row.github?.stars ?? 0) - (a.row.github?.stars ?? 0) ||
					a.row.slug.localeCompare(b.row.slug)
			)
			.slice(0, OVERVIEW_ALTERNATIVES_LIMIT)
			.map(({ count, row }) => ({ ...nameOf(row), count, kind: row.kind })),
		alternativesTotal: alternatives.length,
		categories: categoryPages(rows)
			.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
			.map(({ count, kind, name, slug }) => ({ count, kind, name, slug })),
		comparisons: selectComparisons(rows).map(({ a, b, pair }) => ({
			a: nameOf(a),
			b: nameOf(b),
			pair,
		})),
		totals: kindTotals(rows),
		updatedAt: factsDate(rows),
	};
}
