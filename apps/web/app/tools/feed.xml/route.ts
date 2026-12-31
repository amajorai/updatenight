import { toolsChannel } from "@/src/lib/seo/feed-data";
import { buildRss } from "@/src/lib/seo/feeds";
import { feedHeaders, feedOrUnavailable } from "@/src/lib/seo/xml";

// Built per request, never at build time: a build without the API must not
// bake in an empty feed.
export const dynamic = "force-dynamic";

/** RSS 2.0 feed of the newest tools, linked from the head of /tools. */
export function GET(): Promise<Response> {
	return feedOrUnavailable("/tools/feed.xml", async () => {
		const channel = await toolsChannel();
		return new Response(buildRss(channel, new Date()), {
			headers: feedHeaders("application/rss+xml"),
		});
	});
}
