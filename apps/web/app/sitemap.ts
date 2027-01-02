import type { MetadataRoute } from "next";
import { loadNewsletterSitemap } from "@/src/components/newsletter/sitemap-paths";
import { docsSitemapPaths } from "@/src/docs/lib/sitemap-paths";
import { source } from "@/src/docs/lib/source";
import { ADS_ENABLED } from "@/src/lib/ads-flag";
import { loadOpenCommunityPaths } from "@/src/lib/community-sections-data";
import { loadCommunitySitemap } from "@/src/lib/community-sitemap";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";
import { loadSecuritySitemap } from "@/src/lib/security-data";
import {
	extraSitemapPaths,
	parseSitemapId,
	type SitemapPath,
	staticSitemapPaths,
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
		// The community sections that have enough real entries to be indexed
		// with the stacks and projects in them,
		// and the newsletter and its issues only while the newsletter is
		// public. A rebuild of this file (hourly) follows a change of the
		// switch. The security incidents page is in only while it has one.
		const [community, newsletter, security] = await Promise.all([
			loadOpenCommunityPaths(),
			isNewsletterPublic() ? loadNewsletterSitemap() : [],
			loadSecuritySitemap(),
		]);
		return [
			...staticSitemapPaths(ADS_ENABLED, community),
			...(await loadCommunitySitemap(community)),
			...newsletter,
			...security,
			...docsSitemapPaths(source.getPages()),
		];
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
