import { publicFetch } from "@/src/lib/public-api";
import { SITE_URL } from "@/src/lib/site";
import { itemsOf } from "./api-shape";
import {
	type ApiFeedEntry,
	type ApiFeedNews,
	FEED_ITEM_LIMIT,
	type FeedChannel,
	newsFeedItems,
	toolFeedItems,
} from "./feeds";
import { SITE_NAME } from "./metadata";
import { LIST_PAGES, type NEWS_FEEDS, TOOLS_FEED } from "./pages";
import { SEO_REVALIDATE } from "./sitemap-data";

async function fetchItems<T>(path: string): Promise<T[]> {
	try {
		const data = await publicFetch<unknown>(path, {
			revalidate: SEO_REVALIDATE,
		});
		return itemsOf<T>(data);
	} catch {
		// API down (also during a build without the API): an empty feed now,
		// the next revalidation fills it.
		return [];
	}
}

/** The news channel; `feedPath` is the path of the format being served. */
export async function newsChannel(
	feedPath: (typeof NEWS_FEEDS)[keyof typeof NEWS_FEEDS]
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
