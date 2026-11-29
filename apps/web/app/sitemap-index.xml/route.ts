import { buildSitemapIndexXml } from "@/src/lib/seo/sitemap";
import { loadSitemapIds } from "@/src/lib/seo/sitemap-data";
import { feedHeaders } from "@/src/lib/seo/xml";
import { SITE_URL } from "@/src/lib/site";

// Rebuild the index at most once an hour.
export const revalidate = 3600;

/**
 * The sitemap index, served at /sitemap.xml through a rewrite in
 * next.config.ts. It lists the files of app/sitemap.ts (generateSitemaps).
 */
export async function GET(): Promise<Response> {
	const ids = await loadSitemapIds();
	return new Response(buildSitemapIndexXml(SITE_URL, ids), {
		headers: feedHeaders("application/xml"),
	});
}
