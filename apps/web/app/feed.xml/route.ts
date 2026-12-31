import { newsRssResponse } from "@/src/lib/seo/feed-data";
import { SITE_FEED } from "@/src/lib/seo/metadata";

// Built per request, never at build time: a build without the API must not
// bake in an empty feed.
export const dynamic = "force-dynamic";

/** The site feed of /rss.xml at the path many feed readers try first. */
export function GET(): Promise<Response> {
	return newsRssResponse(SITE_FEED.alias);
}
