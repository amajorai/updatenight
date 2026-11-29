import { newsChannel } from "@/src/lib/seo/feed-data";
import { buildRss } from "@/src/lib/seo/feeds";
import { NEWS_FEEDS } from "@/src/lib/seo/pages";
import { feedHeaders } from "@/src/lib/seo/xml";

export const revalidate = 3600;

/** RSS 2.0 feed of the news, linked from the head of /news. */
export async function GET(): Promise<Response> {
	const channel = await newsChannel(NEWS_FEEDS.rss);
	return new Response(buildRss(channel, new Date()), {
		headers: feedHeaders("application/rss+xml"),
	});
}
