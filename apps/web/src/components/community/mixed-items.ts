import type {
	CommunityPost,
	FollowingGroup,
	FollowTopicRef,
} from "@updatenight/types";
import type { NewsStory } from "@/src/components/news/news-card";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import type { ApiEntry } from "@/src/lib/directory-entries";
import { toEntry } from "./for-you-data";

/** Following names the topic a row came from. */
interface Row {
	from?: FollowTopicRef;
}

interface EntryRow<Entry> extends Row {
	/** When it came out, which is where it stands in Following. */
	at?: string;
	entry: Entry;
	kind: "entry";
}

interface NewsRow extends Row {
	kind: "news";
	story: NewsStory;
}

interface PostRow extends Row {
	kind: "post";
	post: CommunityPost;
}

/** One tool, story or post, as its card reads it. */
export type SingleItem = EntryRow<DiscoveryEntry> | NewsRow | PostRow;

/** One row of a tab that mixes tools, news and posts. */
export type MixedItem = FollowingGroup | SingleItem;

/** A single row as the API sends it, before the entry is read into a card. */
export type ApiSingleItem = EntryRow<ApiEntry> | NewsRow | PostRow;

export type ApiMixedItem = ApiSingleItem | FollowingGroup;

export function toSingleItem(item: ApiSingleItem): SingleItem {
	if (item.kind !== "entry") {
		return item;
	}
	const { publishedAt } = item.entry as { publishedAt?: string };
	return { ...item, at: publishedAt, entry: toEntry(item.entry) };
}

/** The rows of an answer as the cards read them. */
export function toMixedItems(items: ApiMixedItem[]): MixedItem[] {
	if (!Array.isArray(items)) {
		throw new Error("No rows");
	}
	return items.map((item) =>
		item.kind === "group" ? item : toSingleItem(item)
	);
}

export function mixedKey(item: MixedItem): string {
	switch (item.kind) {
		case "entry":
			return `entry-${item.entry._id}`;
		case "group":
			return `group-${item.id}`;
		case "news":
			return `news-${item.story._id}`;
		default:
			return `post-${item.post.id}`;
	}
}
