import type { MetadataRoute } from "next";
import { loadNewsletterSitemap } from "@/src/components/newsletter/sitemap-paths";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import {
	extraSitemapPaths,
	parseSitemapId,
	type SitemapPath,
	STATIC_SITEMAP_PATHS,
	toSitemapItems,
} from "@/src/lib/seo/sitemap";
import {
	fetchSitemapPart,
	loadSitemapExtra,
	loadSitemapIds,
} from "@/src/lib/seo/sitemap-data";
import { SITE_URL } from "@/src/lib/site";

// Rebuild each sitemap file at most once an hour.
export const revalidate = 3600;

/**
 * One sitemap file per part and page, served at /sitemap/<id>.xml. The index
 * that lists them is app/sitemap-index.xml (rewritten from /sitemap.xml).
 */
export async function generateSitemaps(): Promise<{ id: string }[]> {
	const ids = await loadSitemapIds();
	return ids.map((id) => ({ id }));
}

async function sitemapPaths(id: string): Promise<SitemapPath[]> {
	const parsed = parseSitemapId(id);
	if (!parsed) {
		return [];
	}
	if (parsed.kind === "static") {
		// The newsletter and its issues only while the newsletter is public.
		// A rebuild of this file (hourly) follows a change of the switch.
		const newsletter = isNewsletterPublic()
			? await loadNewsletterSitemap()
			: [];
		return [...STATIC_SITEMAP_PATHS, ...newsletter];
	}
	if (parsed.kind === "extra") {
		return extraSitemapPaths(await loadSitemapExtra(), parsed.page);
	}
	return await fetchSitemapPart(parsed.part, parsed.page);
}

export default async function sitemap({
	id,
}: {
	id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
	return toSitemapItems(await sitemapPaths(await id), SITE_URL);
}
