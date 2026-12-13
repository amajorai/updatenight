import {
	buildNewsSitemapXml,
	NEWS_ITEM_PATH,
	newsSitemapArticles,
} from "@/src/lib/seo/news-sitemap";
import { fetchRecentNews } from "@/src/lib/seo/sitemap-data";
import { feedHeaders, sitemapUnavailable } from "@/src/lib/seo/xml";
import { SITE_URL } from "@/src/lib/site";

// Built per request, never at build time: a build without the API must not
// bake in an empty file. The API answer itself is cached for an hour.
export const dynamic = "force-dynamic";

/**
 * Google News sitemap: published news of the last 48 hours, each on its own
 * page here (app/news/[id]). When the API cannot answer it answers 503, never
 * an empty list that crawlers and caches would keep.
 */
export async function GET(): Promise<Response> {
	if (!NEWS_ITEM_PATH) {
		return new Response(buildNewsSitemapXml(SITE_URL, []), {
			headers: feedHeaders("application/xml"),
		});
	}
	let items: unknown[];
	try {
		items = await fetchRecentNews();
	} catch (error) {
		return sitemapUnavailable("news-sitemap.xml", error);
	}
	const articles = newsSitemapArticles(items, new Date(), NEWS_ITEM_PATH);
	return new Response(buildNewsSitemapXml(SITE_URL, articles), {
		headers: feedHeaders("application/xml"),
	});
}
