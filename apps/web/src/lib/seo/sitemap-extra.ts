/**
 * Extra sitemap entries owned by the programmatic pages branch (feat/seo-pages).
 * The main sitemap (app/sitemap.ts) imports this list and publishes every entry.
 * Paths are site relative and start with "/". lastModified is an ISO date string.
 */
export interface SitemapExtraEntry {
	path: string;
	lastModified?: string;
	priority?: number;
}

export const SITEMAP_EXTRA: SitemapExtraEntry[] = [];
