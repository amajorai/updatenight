"use server";

import { NewsCard, type NewsStory } from "@/src/components/news/news-card";
import { isThisBuild } from "@/src/lib/fresh/build-id";
import { listMoment, listPage } from "@/src/lib/list-page";
import { STORIES_PAGE_SIZE } from "@/src/lib/publisher-counts";
import { serverFetch } from "@/src/lib/server-api";

/**
 * The cards of one later page of a publisher's stories, for infinite scroll.
 * Null for a page of another build, which cannot show the cards of this one.
 * `asOf` is when the list was opened: stories published since are left out.
 */
export async function loadStoriesPage(
	build: unknown,
	slug: unknown,
	asOf: unknown,
	page: unknown
) {
	if (!isThisBuild(build)) {
		return null;
	}
	if (typeof slug !== "string" || slug.length === 0 || slug.length > 200) {
		throw new Error("Unknown publisher");
	}
	const query = new URLSearchParams({
		limit: String(STORIES_PAGE_SIZE),
		page: String(listPage(page)),
	});
	const moment = listMoment(asOf);
	if (moment) {
		query.set("asOf", moment);
	}
	const { items } = await serverFetch<{ items: NewsStory[] }>(
		`/api/brands/${encodeURIComponent(slug)}/news?${query}`
	);
	return items.map((story) => (
		<NewsCard headingLevel="h3" key={story._id} story={story} />
	));
}
