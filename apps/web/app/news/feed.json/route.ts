import { newsChannel } from "@/src/lib/seo/feed-data";
import { buildJsonFeed } from "@/src/lib/seo/feeds";
import { NEWS_FEEDS } from "@/src/lib/seo/pages";
import { feedHeaders } from "@/src/lib/seo/xml";

export const revalidate = 3600;

/** JSON Feed 1.1 of the news, linked from the head of /news. */
export async function GET(): Promise<Response> {
	const channel = await newsChannel(NEWS_FEEDS.json);
	return new Response(buildJsonFeed(channel), {
		headers: feedHeaders("application/feed+json"),
	});
}
