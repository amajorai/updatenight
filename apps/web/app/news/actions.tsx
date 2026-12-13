"use server";

import { NewsCard } from "@/src/components/news/news-card";
import { listPage } from "@/src/lib/list-page";
import { fetchNewsPage, newsCategory, newsOrigin } from "@/src/lib/news-list";

/** The cards of one later page of the news list, for infinite scroll. */
export async function loadNewsPage(
	category: unknown,
	origin: unknown,
	page: unknown
) {
	const { items } = await fetchNewsPage(
		newsCategory(category),
		listPage(page),
		newsOrigin(origin)
	);
	return items.map((story) => <NewsCard key={story._id} story={story} />);
}
