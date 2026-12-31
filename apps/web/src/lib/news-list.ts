import type { ItemOrigin } from "@updatenight/types/origin";
import { cache } from "react";
import type { NewsStory } from "@/src/components/news/news-card";
import { NEWS_CATEGORY_LABELS } from "@/src/lib/news";
import { serverFetch } from "@/src/lib/server-api";

/**
 * Up to five top stories (TOP_STORY_COUNT) and a grid of 48, which fills
 * rows of two, three and four.
 */
export const NEWS_PAGE_SIZE = 53;
/** How far back the news page reaches. */
export const NEWS_DAYS = 365;

/** The category when it is a known one, else undefined (all news). */
export function newsCategory(value: unknown): string | undefined {
	return typeof value === "string" && Object.hasOwn(NEWS_CATEGORY_LABELS, value)
		? value
		: undefined;
}

/**
 * "curated" when the value asks for it, else undefined (all news). The page
 * no longer offers "auto", so an old `?origin=auto` link shows all news.
 */
export function newsOrigin(value: unknown): "curated" | undefined {
	return value === "curated" ? value : undefined;
}

/**
 * One page of the news list, newest first. Throws when the API fails. One
 * read per visit: the head of a later page and its list share it. With `asOf`,
 * the list as it was at that moment.
 */
export const fetchNewsPage = cache(function readNewsPage(
	category: string | undefined,
	page: number,
	origin?: ItemOrigin,
	asOf?: string
): Promise<{ items: NewsStory[]; total: number }> {
	const query = new URLSearchParams({
		days: String(NEWS_DAYS),
		limit: String(NEWS_PAGE_SIZE),
		page: String(page),
	});
	if (category) {
		query.set("category", category);
	}
	if (origin) {
		query.set("origin", origin);
	}
	if (asOf) {
		query.set("asOf", asOf);
	}
	return serverFetch<{ items: NewsStory[]; total: number }>(
		`/api/news?${query}`
	);
});
