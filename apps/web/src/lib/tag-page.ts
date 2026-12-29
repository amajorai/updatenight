import { canonicalTag } from "@updatenight/types/tags";
import type { NewsStory } from "@/src/components/news/news-card";
import type { ApiEntry, ApiList } from "./directory-entries";
import { publicFetch } from "./public-api";

/** A tag page is rebuilt at most every 10 minutes. */
const REVALIDATE = 600;

/** How many of each a page of a tag lists. */
export const TAG_ENTRIES_PER_PAGE = 24;
export const TAG_STORIES_PER_PAGE = 8;

/** With fewer things than this a tag page is too thin to index. */
const THIN_BELOW = 3;

/** No tag has this many pages; a higher number is refused by the API. */
const MAX_PAGE = 1000;

type TaggedStory = NewsStory & { topics?: string[] };

export interface TagPageData {
	entries: ApiEntry[];
	entryCount: number;
	page: number;
	pages: number;
	stories: NewsStory[];
	storyCount: number;
	tag: string;
	/** Too few things to be worth a search result. */
	thin: boolean;
}

/**
 * The main form of the tag an address names, or an empty string when it
 * names none. The address part may still be percent-encoded, and a visitor
 * can type a broken encoding.
 */
export function tagFromAddress(part: string): string {
	try {
		return canonicalTag(decodeURIComponent(part));
	} catch {
		return "";
	}
}

/**
 * The published things that carry exactly this tag, newest first, or null
 * when page `page` has none. `tag` is a main form.
 */
export async function fetchTagPage(
	tag: string,
	page: number
): Promise<TagPageData | null> {
	if (page > MAX_PAGE) {
		return null;
	}
	const name = encodeURIComponent(tag);
	const [entries, news] = await Promise.all([
		publicFetch<ApiList>(
			`/api/entries?tags=${name}&page=${page}&limit=${TAG_ENTRIES_PER_PAGE}`,
			{ revalidate: REVALIDATE }
		),
		publicFetch<{ items: TaggedStory[]; total?: number }>(
			`/api/news?topic=${name}&page=${page}&limit=${TAG_STORIES_PER_PAGE}`,
			{ revalidate: REVALIDATE }
		),
	]);
	// "policy" is "ai-policy" in the news, and an API older than the web host
	// does not know `topic` at all: never show a story without the tag.
	const related = news.items.every((story) => story.topics?.includes(tag));
	const stories = related ? news.items : [];
	const storyCount = related ? (news.total ?? stories.length) : 0;
	const entryCount = entries.total ?? entries.items.length;
	if (entries.items.length + stories.length === 0) {
		return null;
	}
	return {
		entries: entries.items,
		entryCount,
		page,
		pages: Math.max(
			Math.ceil(entryCount / TAG_ENTRIES_PER_PAGE),
			Math.ceil(storyCount / TAG_STORIES_PER_PAGE)
		),
		stories,
		storyCount,
		tag,
		thin: entryCount + storyCount < THIN_BELOW,
	};
}

/** "3 tools and 1 news story": what a tag page holds, in words. */
export function tagCounts({
	entryCount,
	storyCount,
}: Pick<TagPageData, "entryCount" | "storyCount">): string {
	const count = (value: number, one: string, many: string) =>
		value > 0
			? [`${value.toLocaleString("en-US")} ${value === 1 ? one : many}`]
			: [];
	return [
		...count(entryCount, "tool", "tools"),
		...count(storyCount, "news story", "news stories"),
	].join(" and ");
}
