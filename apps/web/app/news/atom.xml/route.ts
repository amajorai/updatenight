import { newsChannel } from "@/src/lib/seo/feed-data";
import { buildAtom } from "@/src/lib/seo/feeds";
import { NEWS_FEEDS } from "@/src/lib/seo/pages";
import { feedHeaders } from "@/src/lib/seo/xml";

export const revalidate = 3600;

/** Atom feed of the news, linked from the head of /news. */
export async function GET(): Promise<Response> {
	const channel = await newsChannel(NEWS_FEEDS.atom);
	return new Response(buildAtom(channel, new Date()), {
		headers: feedHeaders("application/atom+xml"),
	});
}
