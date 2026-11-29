import { publicFetch } from "@/src/lib/public-api";
import { itemsOf, sitemapCountsOf } from "./api-shape";
import type { RecentNewsItem } from "./news-sitemap";
import {
	type ApiSitemapPart,
	type SitemapCounts,
	type SitemapPath,
	sitemapIds,
} from "./sitemap";

/** Sitemaps and feeds are rebuilt at most once an hour. */
export const SEO_REVALIDATE = 3600;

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

/** Ids of every sitemap file, from the live counts or the fallback list. */
export async function loadSitemapIds(): Promise<string[]> {
	return sitemapIds(await fetchSitemapCounts());
}

/** One page of one part; empty when the API cannot answer. */
export async function fetchSitemapPart(
	part: ApiSitemapPart,
	page: number
): Promise<SitemapPath[]> {
	try {
		const data = await publicFetch<unknown>(
			`/api/sitemap.json?part=${part}&page=${page}`,
			{ revalidate: SEO_REVALIDATE }
		);
		return itemsOf<SitemapPath>(data);
	} catch {
		// API down: serve an empty file now; the next revalidation fills it.
		return [];
	}
}

/** Published news of the last 48 hours; empty when the API cannot answer. */
export async function fetchRecentNews(): Promise<RecentNewsItem[]> {
	try {
		const data = await publicFetch<unknown>("/api/sitemap.json?part=news", {
			revalidate: SEO_REVALIDATE,
		});
		return itemsOf<RecentNewsItem>(data);
	} catch {
		return [];
	}
}
