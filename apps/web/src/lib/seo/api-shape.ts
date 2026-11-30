import { API_SITEMAP_PARTS, type SitemapCounts } from "./sitemap";

/**
 * Readers for API answers the web host cannot trust the shape of. A web build
 * can run against an API of an older release (the prod API during a check
 * build answers every /api/sitemap.json query with its old one-answer shape),
 * so a missing field must mean "no data", never a crash.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The `items` array of an answer, or an empty list when there is none. */
export function itemsOf<T>(data: unknown): T[] {
	if (!(isRecord(data) && Array.isArray(data.items))) {
		return [];
	}
	return data.items as T[];
}

/**
 * The URL count of each sitemap part from a `?part=index` answer, or null when
 * the answer has no counts (older API), so the caller uses its fallback list.
 * Unknown parts and counts that are not whole numbers of zero or more are
 * dropped.
 */
export function sitemapCountsOf(data: unknown): SitemapCounts | null {
	if (!(isRecord(data) && isRecord(data.counts))) {
		return null;
	}
	const counts: SitemapCounts = {};
	for (const part of API_SITEMAP_PARTS) {
		const value = data.counts[part];
		if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
			counts[part] = value;
		}
	}
	return counts;
}
