"use client";

import type { CommunityPost } from "@updatenight/types";
import type { NewsStory } from "@/src/components/news/news-card";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import type { ApiEntry } from "@/src/lib/directory-entries";
import { FeedEntryCard } from "./feed-entry-card";
import { FeedNewsCard } from "./feed-news-card";
import { FeedPostCard } from "./feed-post-card";
import { toEntry } from "./for-you-data";

/** One row of a tab that mixes tools, news and posts, as the cards read it. */
export type MixedItem =
	| { entry: DiscoveryEntry; kind: "entry" }
	| { kind: "news"; story: NewsStory }
	| { kind: "post"; post: CommunityPost };

/** The same row as the API sends it, before the entry is read into a card. */
export type ApiMixedItem =
	| { entry: ApiEntry; kind: "entry" }
	| { kind: "news"; story: NewsStory }
	| { kind: "post"; post: CommunityPost };

/** The rows of an answer as the cards read them. */
export function toMixedItems(items: ApiMixedItem[]): MixedItem[] {
	if (!Array.isArray(items)) {
		throw new Error("No rows");
	}
	return items.map((item) =>
		item.kind === "entry" ? { ...item, entry: toEntry(item.entry) } : item
	);
}

export function mixedKey(item: MixedItem): string {
	if (item.kind === "entry") {
		return `entry-${item.entry._id}`;
	}
	if (item.kind === "news") {
		return `news-${item.story._id}`;
	}
	return `post-${item.post.id}`;
}

/** The rows of Trending and Following, each as its own kind of card. */
export function MixedRows({
	authenticated,
	items,
}: {
	authenticated: boolean;
	items: MixedItem[];
}) {
	return (
		<div className="un-arrive space-y-1">
			{items.map((item) => {
				if (item.kind === "entry") {
					return (
						<FeedEntryCard
							authenticated={authenticated}
							entry={item.entry}
							key={mixedKey(item)}
							surface="feed"
						/>
					);
				}
				if (item.kind === "news") {
					return (
						<FeedNewsCard
							authenticated={authenticated}
							key={mixedKey(item)}
							story={item.story}
							surface="feed"
						/>
					);
				}
				return (
					<FeedPostCard
						authenticated={authenticated}
						initialPost={item.post}
						key={mixedKey(item)}
						surface="feed"
					/>
				);
			})}
		</div>
	);
}
