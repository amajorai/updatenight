"use server";

import { NewsCard } from "@/src/components/news/news-card";
import { isThisBuild } from "@/src/lib/fresh/build-id";
import { listPage } from "@/src/lib/list-page";
import { fetchNewsPage, newsCategory, newsOrigin } from "@/src/lib/news-list";

/**
 * The cards of one later page of the news list, for infinite scroll. Null for
 * a page of another build, which cannot show the cards of this one.
 */
export async function loadNewsPage(
	build: unknown,
	category: unknown,
	origin: unknown,
	page: unknown
) {
	if (!isThisBuild(build)) {
		return null;
	}
	const { items } = await fetchNewsPage(
		newsCategory(category),
		listPage(page),
		newsOrigin(origin)
	);
	return items.map((story) => <NewsCard key={story._id} story={story} />);
}
