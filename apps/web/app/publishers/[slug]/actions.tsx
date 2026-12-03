"use server";

import { NewsCard, type NewsStory } from "@/src/components/news/news-card";
import { listPage } from "@/src/lib/list-page";
import { STORIES_PAGE_SIZE } from "@/src/lib/publisher-counts";
import { serverFetch } from "@/src/lib/server-api";

/** The cards of one later page of a publisher's stories, for infinite scroll. */
export async function loadStoriesPage(slug: unknown, page: unknown) {
	if (typeof slug !== "string" || slug.length === 0 || slug.length > 200) {
		throw new Error("Unknown publisher");
	}
	const query = new URLSearchParams({
		limit: String(STORIES_PAGE_SIZE),
		page: String(listPage(page)),
	});
	const { items } = await serverFetch<{ items: NewsStory[] }>(
		`/api/brands/${encodeURIComponent(slug)}/news?${query}`
	);
	return items.map((story) => (
		<NewsCard headingLevel="h3" key={story._id} story={story} />
	));
}
