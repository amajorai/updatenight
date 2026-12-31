/**
 * Step 1 of the automatic scrape: read every news feed, keep the fresh
 * stories that no outlet or earlier run already told, and hand them on as
 * source messages of kind "feed". The AI stages turn them into news.
 */

import { runPool } from "../bulk/run-pool.ts";
import type { SourceMessage } from "../bulk/shares.ts";
import { errorMessage } from "../error-text.ts";
import { parseFeed } from "./feed-parse.ts";
import {
	dropRepeats,
	type FeedStory,
	freshItems,
	type KnownStory,
	type NewsFeed,
	storyToSource,
} from "./feeds.ts";
import type { FetchText } from "./http.ts";

/** Days of stored news that count as already told. */
const KNOWN_STORY_DAYS = 7;
const FEED_CONCURRENCY = 4;
const FEED_MAX_BYTES = 3 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface NewsStepStats {
	feedErrors: string[];
	feeds: number;
	/** Fresh stories found across the feeds. */
	fresh: number;
	/** Stories dropped because another outlet or an earlier run told them. */
	repeats: number;
	/** Stories handed on to ingest. */
	stories: number;
}

export interface NewsStepDeps {
	fetchText: FetchText;
	/** The news since `since`, and the feed rows stored since then. */
	knownStories: (since: Date) => Promise<KnownStory[]>;
	now: Date;
}

async function readFeed(
	deps: NewsStepDeps,
	feed: NewsFeed
): Promise<FeedStory[]> {
	const response = await deps.fetchText(feed.url, {
		maxBytes: FEED_MAX_BYTES,
		headers: {
			accept:
				"application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.5",
		},
	});
	if (response.status !== 200) {
		throw new Error(`answered ${response.status}`);
	}
	return freshItems(parseFeed(response.text), deps.now).map((item) => ({
		feed,
		item,
	}));
}

export async function collectNewsStories(
	deps: NewsStepDeps,
	feeds: readonly NewsFeed[]
): Promise<{
	messages: SourceMessage[];
	/** The dropped stories, for the compile step. */
	repeated: FeedStory[];
	stats: NewsStepStats;
}> {
	const stories: FeedStory[] = [];
	const feedErrors: string[] = [];
	await runPool(
		feeds,
		FEED_CONCURRENCY,
		async (feed) => {
			try {
				stories.push(...(await readFeed(deps, feed)));
			} catch (error) {
				feedErrors.push(`${feed.name}: ${errorMessage(error)}`);
			}
		},
		() => false
	);
	const since = new Date(deps.now.getTime() - KNOWN_STORY_DAYS * DAY_MS);
	const { dropped, kept, repeats } = dropRepeats(
		stories,
		await deps.knownStories(since)
	);
	return {
		messages: kept.map((story) => storyToSource(story, deps.now)),
		repeated: dropped,
		stats: {
			feeds: feeds.length,
			feedErrors,
			fresh: stories.length,
			repeats,
			stories: kept.length,
		},
	};
}
