"use server";

import { NewsCard } from "@/src/components/news/news-card";
import { isThisBuild } from "@/src/lib/fresh/build-id";
import { listMoment, listPage } from "@/src/lib/list-page";
import { fetchNewsPage, newsCategory, newsOrigin } from "@/src/lib/news-list";

/**
 * The cards of one later page of the news list, for infinite scroll. Null for
 * a page of another build, which cannot show the cards of this one. `asOf` is
 * when the list was opened: stories published since would move the ones on
 * screen onto this page.
 */
export async function loadNewsPage(
	build: unknown,
	category: unknown,
	origin: unknown,
	asOf: unknown,
	page: unknown
) {
	if (!isThisBuild(build)) {
		return null;
	}
	const only = newsCategory(category);
	const { items } = await fetchNewsPage(
		only,
		listPage(page),
		newsOrigin(origin),
		listMoment(asOf)
	);
	return items.map((story) => (
		<NewsCard key={story._id} showCategory={!only} story={story} />
	));
}
