import {
	ALTERNATIVES_LIMIT,
	alternativesPath,
	categoryFromSlug,
	type LandingKind,
} from "@updatenight/types/landings";
import { permanentRedirect } from "next/navigation";
import { isNotFoundError } from "@/src/lib/api-error";
import { publicFetch } from "@/src/lib/public-api";
import { itemsOf } from "./api-shape";
import {
	type AlternativesData,
	alternativesFromList,
	type CategoryLandingData,
	categoryLandingFromList,
	type EntryNewsItem,
	type LandingEntry,
	readAlternatives,
	readCategoryLanding,
	readEntryNews,
	readPublisherEntries,
} from "./landings";
import {
	type ComparisonData,
	type LandingOverview,
	readComparison,
	readOverview,
} from "./landings-compare";
import type { SitemapExtraEntry } from "./sitemap-extra";

/**
 * Loaders of the landing pages. Public catalog data only, cached for every
 * visitor. Each loader first asks the landing API and falls back to the plain
 * catalog routes when the API is older and has no landing route, so a web
 * host ahead of its API still renders the pages (with less data).
 */

/** Landing pages are rebuilt at most every 10 minutes. */
export const LANDING_REVALIDATE = 600;

/** The overview reads the whole catalog, so it is kept as long as the sitemap. */
const OVERVIEW_REVALIDATE = 3600;

/** The most entries a category landing lists in the fallback. */
const FALLBACK_LIST_LIMIT = 60;

/**
 * The category landing of one kind, or null when the slug names no taxonomy
 * category. An API failure of the fallback reaches the route's error state.
 */
export async function fetchCategoryLanding(
	kind: LandingKind,
	slug: string
): Promise<CategoryLandingData | null> {
	const category = categoryFromSlug(slug);
	if (!category) {
		return null;
	}
	try {
		const data = await publicFetch<unknown>(
			`/api/landings/category?kind=${kind}&category=${category.slug}`,
			{ revalidate: LANDING_REVALIDATE }
		);
		const landing = readCategoryLanding(data, kind, category);
		if (landing) {
			return landing;
		}
	} catch {
		// Older API without the landing route: the plain list below.
	}
	const list = await publicFetch<unknown>(
		`/api/entries?kind=${kind}&category=${encodeURIComponent(category.name)}&limit=${FALLBACK_LIST_LIMIT}`,
		{ revalidate: LANDING_REVALIDATE }
	);
	return categoryLandingFromList(list, kind, category);
}

async function alternativesFallback(
	kind: LandingKind,
	slug: string
): Promise<AlternativesData | null> {
	let detail: unknown;
	try {
		detail = await publicFetch<unknown>(
			`/api/entries/${kind}/${encodeURIComponent(slug)}`,
			{ revalidate: LANDING_REVALIDATE }
		);
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
	// A duplicate merged into another entry: its page moves there, as the
	// entry page does (see fetchEntryDetail).
	const kept = (detail as { slug?: unknown } | null)?.slug;
	if (typeof kept === "string" && kept && kept !== slug) {
		permanentRedirect(alternativesPath(kind, kept));
	}
	const categories =
		typeof detail === "object" &&
		detail !== null &&
		Array.isArray((detail as { categories?: unknown }).categories)
			? (detail as { categories: unknown[] }).categories.filter(
					(item): item is string =>
						typeof item === "string" && !item.includes(",")
				)
			: [];
	const list =
		categories.length > 0
			? await publicFetch<unknown>(
					`/api/entries?kind=${kind}&category=${encodeURIComponent(categories.join(","))}&limit=200&withTotal=false`,
					{ revalidate: LANDING_REVALIDATE }
				)
			: { items: [] };
	return alternativesFromList(detail, list, kind, ALTERNATIVES_LIMIT);
}

/** The alternatives of a published entry, or null when there is no entry. */
export async function fetchAlternatives(
	kind: LandingKind,
	slug: string
): Promise<AlternativesData | null> {
	try {
		const data = await publicFetch<unknown>(
			`/api/landings/alternatives?kind=${kind}&slug=${encodeURIComponent(slug)}`,
			{ revalidate: LANDING_REVALIDATE }
		);
		const read = readAlternatives(data, kind);
		if (read) {
			return read;
		}
	} catch {
		// A 404 means no entry or an older API; the fallback tells them apart.
	}
	return await alternativesFallback(kind, slug);
}

/**
 * Two tools side by side, in either order of their slugs, or null when they
 * cannot be compared.
 */
export async function fetchComparison(
	pair: string
): Promise<ComparisonData | null> {
	try {
		return readComparison(
			await publicFetch<unknown>(
				`/api/landings/compare?pair=${encodeURIComponent(pair)}`,
				{ revalidate: LANDING_REVALIDATE }
			)
		);
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}

/**
 * What the landing pages hold: the indexed comparisons, the categories and
 * the counts. Null when the API cannot answer, so no page fails on it.
 */
export async function fetchLandingOverview(): Promise<LandingOverview | null> {
	try {
		return readOverview(
			await publicFetch<unknown>("/api/landings/overview", {
				revalidate: OVERVIEW_REVALIDATE,
			})
		);
	} catch {
		return null;
	}
}

/** Published news that name the entry; empty when the API cannot answer. */
export async function fetchEntryNews(
	entryId: string
): Promise<EntryNewsItem[]> {
	try {
		const data = await publicFetch<unknown>(
			`/api/landings/entry-news/${encodeURIComponent(entryId)}`,
			{ revalidate: LANDING_REVALIDATE }
		);
		return readEntryNews(data);
	} catch {
		return [];
	}
}

/** Other published entries of the same kind by the same publisher. */
export async function fetchPublisherEntries(
	brandSlug: string,
	kind: LandingKind,
	exceptSlug: string
): Promise<LandingEntry[]> {
	try {
		const data = await publicFetch<unknown>(
			`/api/brands/${encodeURIComponent(brandSlug)}/entries`,
			{ revalidate: LANDING_REVALIDATE }
		);
		return readPublisherEntries(data, kind, exceptSlug);
	} catch {
		return [];
	}
}

/**
 * The index-worthy landing pages for the sitemap; empty when the API is older
 * than the landing route. Throws when the API cannot answer.
 */
export async function fetchLandingSitemap(): Promise<SitemapExtraEntry[]> {
	let data: unknown;
	try {
		data = await publicFetch<unknown>("/api/landings/sitemap", {
			revalidate: 3600,
		});
	} catch (error) {
		if (isNotFoundError(error)) {
			return [];
		}
		throw error;
	}
	return itemsOf<Record<string, unknown>>(data).flatMap((item) => {
		const path = item?.path;
		const lastmod = item?.lastmod;
		if (typeof path !== "string" || !path.startsWith("/")) {
			return [];
		}
		const priority = Number(item.priority);
		return [
			{
				path,
				...(typeof lastmod === "string" ? { lastModified: lastmod } : {}),
				...(Number.isFinite(priority) ? { priority } : {}),
			},
		];
	});
}
