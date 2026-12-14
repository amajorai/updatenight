import { newsRssResponse } from "@/src/lib/seo/feed-data";
import { NEWS_FEEDS } from "@/src/lib/seo/pages";

export const revalidate = 3600;

/** RSS 2.0 feed of the news, linked from the head of /news. */
export function GET(): Promise<Response> {
	return newsRssResponse(NEWS_FEEDS.rss);
}
