import { newsRssResponse } from "@/src/lib/seo/feed-data";
import { SITE_FEED } from "@/src/lib/seo/metadata";

export const revalidate = 3600;

/** RSS 2.0 feed of the site, linked from the head of every page. */
export function GET(): Promise<Response> {
	return newsRssResponse(SITE_FEED.rss);
}
