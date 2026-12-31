import { isRecord } from "@/src/lib/is-record";
import { publicFetch } from "@/src/lib/public-api";
import { itemsOf, sitemapCountsOf } from "./api-shape";
import { fetchLandingSitemap } from "./landings-data";
import {
	type ApiSitemapPart,
	type SitemapCounts,
	type SitemapPath,
	sitemapIds,
} from "./sitemap";
import { SITEMAP_EXTRA, type SitemapExtraEntry } from "./sitemap-extra";

/** The big sitemap files read the API at most once an hour. */
export const SEO_REVALIDATE = 3600;

/**
 * Feeds and the news sitemap read the API for every answer. With a kept
 * answer, Next.js gives the first reader after the hour the old one and
 * renews it behind that: on a path with a few readers a day, everybody gets
 * the list of the reader before them.
 */
export const FEED_REVALIDATE = 0;

/** URL counts of each part, or null when the API cannot answer. */
export async function fetchSitemapCounts(): Promise<SitemapCounts | null> {
	try {
		const data = await publicFetch<unknown>("/api/sitemap.json?part=index", {
			revalidate: SEO_REVALIDATE,
		});
		// An older API answers without counts: use the fallback list.
		return sitemapCountsOf(data);
	} catch {
		// API down (also during a build without the API).
		return null;
	}
}

/**
 * SITEMAP_EXTRA plus the index-worthy landing pages (category landings and
 * alternatives pages of feat/seo-pages) the API lists. Throws when the API
 * cannot answer, so the file is an error and not an empty list.
 */
export async function loadSitemapExtra(): Promise<SitemapExtraEntry[]> {
	return [...SITEMAP_EXTRA, ...(await fetchLandingSitemap())];
}

/** How many extra pages there are; 1 when the API cannot answer. */
async function countSitemapExtra(): Promise<number> {
	try {
		return Math.max(1, (await loadSitemapExtra()).length);
	} catch {
		return 1;
	}
}

/**
 * Ids of every sitemap file, from the live counts or the fallback list. The
 * first extra file is always listed, like the fallback parts, so a build
 * against an API without the landing route still creates it and the next
 * revalidation fills it.
 */
export async function loadSitemapIds(): Promise<string[]> {
	const [counts, extraCount] = await Promise.all([
		fetchSitemapCounts(),
		countSitemapExtra(),
	]);
	return sitemapIds(counts, { extraCount });
}

/**
 * The `items` of a sitemap answer. An answer without an items list is an
 * error, like a failed request: a sitemap file must never go out empty
 * because the data could not be read.
 */
export function sitemapItemsOf<T>(data: unknown, path: string): T[] {
	if (!(isRecord(data) && Array.isArray(data.items))) {
		throw new Error(`Sitemap data without items from ${path}`);
	}
	return itemsOf<T>(data);
}

/**
 * One page of one part. Throws when the API cannot answer, so the sitemap
 * file answers 5xx (and crawlers retry) instead of an empty list.
 */
export async function fetchSitemapPart(
	part: ApiSitemapPart,
	page: number
): Promise<SitemapPath[]> {
	const path = `/api/sitemap.json?part=${part}&page=${page}`;
	const data = await publicFetch<unknown>(path, {
		revalidate: SEO_REVALIDATE,
	});
	return sitemapItemsOf<SitemapPath>(data, path);
}

/**
 * Published news of the last 48 hours. Throws when the API cannot answer, so
 * the news sitemap answers 5xx instead of an empty list.
 */
export async function fetchRecentNews(): Promise<unknown[]> {
	const path = "/api/sitemap.json?part=news";
	const data = await publicFetch<unknown>(path, {
		revalidate: FEED_REVALIDATE,
	});
	return sitemapItemsOf<unknown>(data, path);
}
