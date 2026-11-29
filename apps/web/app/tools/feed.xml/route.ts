import { toolsChannel } from "@/src/lib/seo/feed-data";
import { buildRss } from "@/src/lib/seo/feeds";
import { feedHeaders } from "@/src/lib/seo/xml";

export const revalidate = 3600;

/** RSS 2.0 feed of the newest tools, linked from the head of /tools. */
export async function GET(): Promise<Response> {
	const channel = await toolsChannel();
	return new Response(buildRss(channel, new Date()), {
		headers: feedHeaders("application/rss+xml"),
	});
}
