import type { SitemapPath } from "@/src/lib/seo/sitemap";

/** What the sitemap needs of a docs page. */
export interface DocsSitemapPage {
	data: { lastModified?: Date };
	url: string;
}

/** The docs home and every page below it, for the sitemap. */
export function docsSitemapPaths(
	pages: readonly DocsSitemapPage[]
): SitemapPath[] {
	return pages.map(({ data, url }) => ({
		path: url,
		priority: "0.5",
		...(data.lastModified ? { lastmod: data.lastModified.toISOString() } : {}),
	}));
}
