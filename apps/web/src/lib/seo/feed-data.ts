import { publicFetch } from "@/src/lib/public-api";
import { SITE_URL } from "@/src/lib/site";
import {
	type ApiFeedEntry,
	type ApiFeedNews,
	buildRss,
	FEED_ITEM_LIMIT,
	type FeedChannel,
	newsFeedItems,
	toolFeedItems,
} from "./feeds";
import { type SITE_FEED, SITE_NAME } from "./metadata";
import { LIST_PAGES, type NEWS_FEEDS, TOOLS_FEED } from "./pages";
import { FEED_REVALIDATE, sitemapItemsOf } from "./sitemap-data";
import { feedHeaders, feedOrUnavailable } from "./xml";

/** The items of a list. Throws when the API cannot answer. */
async function fetchItems<T>(path: string): Promise<T[]> {
	const data = await publicFetch<unknown>(path, {
		revalidate: FEED_REVALIDATE,
	});
	return sitemapItemsOf<T>(data, path);
}

/** A path that serves the news feed: /news/* or the site feed paths. */
export type NewsFeedPath =
	| (typeof NEWS_FEEDS)[keyof typeof NEWS_FEEDS]
	| typeof SITE_FEED.rss
	| typeof SITE_FEED.alias;

/** The news channel; `feedPath` is the path of the format being served. */
export async function newsChannel(
	feedPath: NewsFeedPath
): Promise<FeedChannel> {
	const news = await fetchItems<ApiFeedNews>(
		`/api/news?limit=${FEED_ITEM_LIMIT}&days=3650`
	);
	return {
		title: `${SITE_NAME} news`,
		description: LIST_PAGES.news.description,
		homeUrl: `${SITE_URL}/news`,
		feedUrl: `${SITE_URL}${feedPath}`,
		items: newsFeedItems(SITE_URL, news),
	};
}

/**
 * The RSS answer of the news feed at `feedPath`, which is also its self link.
 * /news/feed.xml, /rss.xml and /feed.xml all serve it.
 */
export function newsRssResponse(feedPath: NewsFeedPath): Promise<Response> {
	return feedOrUnavailable(feedPath, async () => {
		const channel = await newsChannel(feedPath);
		return new Response(buildRss(channel, new Date()), {
			headers: feedHeaders("application/rss+xml"),
		});
	});
}

/** The channel of the newest published tools. */
export async function toolsChannel(): Promise<FeedChannel> {
	const tools = await fetchItems<ApiFeedEntry>(
		`/api/entries?kind=tool&limit=${FEED_ITEM_LIMIT}&withTotal=false`
	);
	return {
		title: `New tools on ${SITE_NAME}`,
		description: LIST_PAGES.tools.description,
		homeUrl: `${SITE_URL}/tools`,
		feedUrl: `${SITE_URL}${TOOLS_FEED}`,
		items: toolFeedItems(SITE_URL, tools),
	};
}
