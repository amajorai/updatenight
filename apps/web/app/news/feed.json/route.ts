import { newsChannel } from "@/src/lib/seo/feed-data";
import { buildJsonFeed } from "@/src/lib/seo/feeds";
import { NEWS_FEEDS } from "@/src/lib/seo/pages";
import { feedHeaders, feedOrUnavailable } from "@/src/lib/seo/xml";

// Built per request, never at build time: a build without the API must not
// bake in an empty feed.
export const dynamic = "force-dynamic";

/** JSON Feed 1.1 of the news, linked from the head of /news. */
export function GET(): Promise<Response> {
	return feedOrUnavailable(NEWS_FEEDS.json, async () => {
		const channel = await newsChannel(NEWS_FEEDS.json);
		return new Response(buildJsonFeed(channel), {
			headers: feedHeaders("application/feed+json"),
		});
	});
}
