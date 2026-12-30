import type { CommunityPost } from "@updatenight/types";
import type { NewsStory } from "@/src/components/news/news-card";
import type { ForYouShown } from "../for-you-data";
import { neverLoaded } from "./feed-pages";
import type { FeedStatus } from "./feed-rows";
import type { Stream } from "./use-feed-return";

/** What the feed shows of the posts and stories that are loaded. */
export function feedView({
	above,
	news,
	posts,
	status,
}: {
	/** What For you shows over the feed; null on every other tab. */
	above: ForYouShown | null;
	news: Stream<NewsStory>;
	posts: Stream<CommunityPost>;
	status: FeedStatus;
}) {
	const unloaded = neverLoaded(posts) || neverLoaded(news);
	const nothing = posts.items.length === 0 && news.items.length === 0;
	return {
		done: !(posts.more || news.more),
		empty: nothing && !unloaded,
		feedNews: above
			? news.items.filter((story) => !above.stories.has(story._id))
			: news.items,
		feedPosts: above
			? posts.items.filter((post) => !above.posts.has(post.id))
			: posts.items,
		// A first page that failed waits for Try again, as a later one does.
		footStatus: unloaded && status === "idle" ? ("error" as const) : status,
		nothing,
	};
}
