import type { MetadataRoute } from "next";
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

// Built per request, never at build time: a build without the API must not
// bake in empty files. The API answers themselves are cached for an hour.
export const dynamic = "force-dynamic";

/**
 * One sitemap file per part and page, served at /sitemap/<id>.xml. The index
 * that lists them is app/sitemap-index.xml (rewritten from /sitemap.xml).
 * When the API cannot answer for a part, the file errors (5xx) instead of
 * going out empty (fetchSitemapPart throws).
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
		return STATIC_SITEMAP_PATHS;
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
