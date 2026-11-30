import {
	buildNewsSitemapXml,
	NEWS_ITEM_PATH,
	newsSitemapArticles,
} from "@/src/lib/seo/news-sitemap";
import { fetchRecentNews } from "@/src/lib/seo/sitemap-data";
import { feedHeaders } from "@/src/lib/seo/xml";
import { SITE_URL } from "@/src/lib/site";

// Rebuild at most once an hour.
export const revalidate = 3600;

/**
 * Google News sitemap: published news of the last 48 hours that has a page
 * on this site (see NEWS_ITEM_PATH). Empty until news item pages exist.
 */
export async function GET(): Promise<Response> {
	const items = NEWS_ITEM_PATH ? await fetchRecentNews() : [];
	const articles = newsSitemapArticles(items, new Date(), NEWS_ITEM_PATH);
	return new Response(buildNewsSitemapXml(SITE_URL, articles), {
		headers: feedHeaders("application/xml"),
	});
}
