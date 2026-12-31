import { newsRssResponse } from "@/src/lib/seo/feed-data";
import { SITE_FEED } from "@/src/lib/seo/metadata";

// Built per request, never at build time: a build without the API must not
// bake in an empty feed.
export const dynamic = "force-dynamic";

/** RSS 2.0 feed of the site, linked from the head of every page. */
export function GET(): Promise<Response> {
	return newsRssResponse(SITE_FEED.rss);
}
