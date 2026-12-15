import { newsRssResponse } from "@/src/lib/seo/feed-data";
import { SITE_FEED } from "@/src/lib/seo/metadata";

export const revalidate = 3600;

/** The site feed of /rss.xml at the path many feed readers try first. */
export function GET(): Promise<Response> {
	return newsRssResponse(SITE_FEED.alias);
}
