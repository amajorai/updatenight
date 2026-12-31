import { newsChannel } from "@/src/lib/seo/feed-data";
import { buildAtom } from "@/src/lib/seo/feeds";
import { NEWS_FEEDS } from "@/src/lib/seo/pages";
import { feedHeaders, feedOrUnavailable } from "@/src/lib/seo/xml";

// Built per request, never at build time: a build without the API must not
// bake in an empty feed.
export const dynamic = "force-dynamic";

/** Atom feed of the news, linked from the head of /news. */
export function GET(): Promise<Response> {
	return feedOrUnavailable(NEWS_FEEDS.atom, async () => {
		const channel = await newsChannel(NEWS_FEEDS.atom);
		return new Response(buildAtom(channel, new Date()), {
			headers: feedHeaders("application/atom+xml"),
		});
	});
}
