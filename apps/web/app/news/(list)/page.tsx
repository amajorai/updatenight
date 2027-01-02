import type { ItemOrigin } from "@updatenight/types/origin";
import { InfiniteList } from "@/src/components/infinite-list";
import { JsonLd } from "@/src/components/json-ld";
import { ListingError } from "@/src/components/listing-error";
import {
	NewsCard,
	NewsLead,
	type NewsStory,
} from "@/src/components/news/news-card";
import { NewsEmpty } from "@/src/components/news/news-empty";
import {
	type NewsCategoryCount,
	NewsFilters,
	NewsOriginSwitch,
	newsHref,
} from "@/src/components/news/news-filters";
import { NewsTopStories } from "@/src/components/news/news-top-stories";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { PullToReload } from "@/src/components/pull-to-reload";
import { ListShare } from "@/src/components/share/list-share";
import { BUILD_ID } from "@/src/lib/fresh/build-id";
import { listPage } from "@/src/lib/list-page";
import {
	fetchNewsPage,
	NEWS_DAYS,
	NEWS_PAGE_SIZE,
	newsCategory,
	newsOrigin,
} from "@/src/lib/news-list";
import { splitTopStories } from "@/src/lib/news-top";
import type { SearchParams } from "@/src/lib/seo/metadata";
import { newsListJsonLd } from "@/src/lib/seo/page-lists";
import { newsListMetadata } from "@/src/lib/seo/pages";
import { serverFetch } from "@/src/lib/server-api";
import { loadNewsPage } from "../actions";

export function generateMetadata(props: {
	searchParams: Promise<SearchParams>;
}) {
	return newsListMetadata(
		props,
		async (page) =>
			(await fetchNewsPage(undefined, page, undefined)).items.length
	);
}

/** Cards in the first row of the widest grid. */
const FIRST_ROW = 3;

interface NewsPageData {
	categories: NewsCategoryCount[];
	stories: NewsStory[];
	total: number;
}

async function fetchNews(
	category: string | undefined,
	page: number,
	origin: ItemOrigin | undefined
): Promise<NewsPageData | null> {
	try {
		const [list, counts] = await Promise.all([
			fetchNewsPage(category, page, origin),
			// The filter is extra: the page still shows the news without it.
			serverFetch<{ items: NewsCategoryCount[] }>(
				`/api/news/categories?days=${NEWS_DAYS}${origin ? `&origin=${origin}` : ""}`
			).catch(() => ({ items: [] })),
		]);
		return {
			categories: counts.items,
			stories: list.items,
			total: list.total,
		};
	} catch {
		// null, not an empty list, so a failed call never looks like "no news yet".
		return null;
	}
}

export default async function NewsPage({
	searchParams,
}: {
	searchParams: Promise<{ category?: string; origin?: string; page?: string }>;
}) {
	const params = await searchParams;
	const category = newsCategory(params.category);
	const origin = newsOrigin(params.origin);
	const page = listPage(params.page);
	const asOf = new Date().toISOString();
	const data = await fetchNews(category, page, origin);
	if (!data) {
		return <ListingError title="News" />;
	}

	const { categories, stories, total } = data;
	// The top stories are the newest ones that have a picture.
	const { rest, top } = splitTopStories(stories);
	const all = categories.reduce((sum, c) => sum + c.count, 0);
	const plain = page === 1 && !category && !origin;
	const listJsonLd = plain ? newsListJsonLd(stories) : null;

	return (
		<PageShell className="relative">
			<PullToReload what="the news" />
			{listJsonLd && <JsonLd data={listJsonLd} />}
			<PageHeader
				actions={<NewsOriginSwitch category={category} origin={origin} />}
				className="mb-7"
				title="News"
			/>
			{categories.length > 0 && (
				<NewsFilters
					active={category}
					categories={categories}
					origin={origin}
					total={all}
				/>
			)}

			{stories.length === 0 ? (
				<NewsEmpty category={category} origin={origin} total={total} />
			) : (
				<>
					{top.length > 1 ? (
						<NewsTopStories stories={top} />
					) : (
						top[0] && <NewsLead story={top[0]} />
					)}
					<InfiniteList
						className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3"
						// A new list for every filter: pages loaded for one never stay
						// under another.
						key={[category, origin, page].join("|")}
						loadPage={loadNewsPage.bind(null, BUILD_ID, category, origin, asOf)}
						nextHref={newsHref(category, page + 1, origin)}
						noun="news"
						page={page}
						pages={Math.ceil(total / NEWS_PAGE_SIZE)}
					>
						{/* Without a top story the first row is what the page opens with. */}
						{rest.map((story, index) => (
							<NewsCard
								key={story._id}
								priority={top.length === 0 && index < FIRST_ROW}
								showCategory={!category}
								story={story}
							/>
						))}
					</InfiniteList>
				</>
			)}
			<ListShare path="/news" title="AI and developer news" />
		</PageShell>
	);
}
