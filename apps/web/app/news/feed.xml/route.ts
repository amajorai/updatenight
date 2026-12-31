import { newsRssResponse } from "@/src/lib/seo/feed-data";
import { NEWS_FEEDS } from "@/src/lib/seo/pages";

// Built per request, never at build time: a build without the API must not
// bake in an empty feed.
export const dynamic = "force-dynamic";

/** RSS 2.0 feed of the news, linked from the head of /news. */
export function GET(): Promise<Response> {
	return newsRssResponse(NEWS_FEEDS.rss);
}
