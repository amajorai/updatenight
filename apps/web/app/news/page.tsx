import { EmptyState } from "@updatenight/ui/components/empty";
import { Newspaper } from "lucide-react";
import { InfiniteList } from "@/src/components/infinite-list";
import { ListingError } from "@/src/components/listing-error";
import {
	NewsCard,
	NewsLead,
	type NewsStory,
} from "@/src/components/news/news-card";
import {
	type NewsCategoryCount,
	NewsFilters,
	newsHref,
} from "@/src/components/news/news-filters";
import { NewsTopStories } from "@/src/components/news/news-top-stories";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { ListShare } from "@/src/components/share/list-share";
import { listPage } from "@/src/lib/list-page";
import {
	fetchNewsPage,
	NEWS_DAYS,
	NEWS_PAGE_SIZE,
	newsCategory,
} from "@/src/lib/news-list";
import { splitTopStories } from "@/src/lib/news-top";
import { newsListMetadata } from "@/src/lib/seo/pages";
import { serverFetch } from "@/src/lib/server-api";
import { loadNewsPage } from "./actions";

export const generateMetadata = newsListMetadata;

const SUBTITLE =
	"What shipped, what changed and what people are arguing about. Newest first.";

interface NewsPageData {
	categories: NewsCategoryCount[];
	stories: NewsStory[];
	total: number;
}

async function fetchNews(
	category: string | undefined,
	page: number
): Promise<NewsPageData | null> {
	try {
		const [list, counts] = await Promise.all([
			fetchNewsPage(category, page),
			// The filter is extra: the page still shows the news without it.
			serverFetch<{ items: NewsCategoryCount[] }>(
				`/api/news/categories?days=${NEWS_DAYS}`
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
	searchParams: Promise<{ category?: string; page?: string }>;
}) {
	const params = await searchParams;
	const category = newsCategory(params.category);
	const page = listPage(params.page);
	const data = await fetchNews(category, page);
	if (!data) {
		return <ListingError subtitle={SUBTITLE} title="News" />;
	}

	const { categories, stories, total } = data;
	// The top stories are the newest ones that have a picture.
	const { rest, top } = splitTopStories(stories);
	const all = categories.reduce((sum, c) => sum + c.count, 0);

	return (
		<PageShell>
			<PageHeader className="mb-7" subtitle={SUBTITLE} title="News" />
			{categories.length > 0 && (
				<NewsFilters active={category} categories={categories} total={all} />
			)}

			{stories.length === 0 ? (
				<EmptyState
					description="News shared by the community shows up here, newest first."
					icon={<Newspaper aria-hidden="true" className="size-5" />}
					title="No news yet"
				/>
			) : (
				<>
					{top.length > 1 ? (
						<NewsTopStories stories={top} />
					) : (
						top[0] && <NewsLead story={top[0]} />
					)}
					<InfiniteList
						className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3"
						loadPage={loadNewsPage.bind(null, category)}
						nextHref={newsHref(category, page + 1)}
						noun="news"
						page={page}
						pages={Math.ceil(total / NEWS_PAGE_SIZE)}
					>
						{rest.map((story) => (
							<NewsCard key={story._id} story={story} />
						))}
					</InfiniteList>
				</>
			)}
			<ListShare path="/news" title="AI and developer news" />
		</PageShell>
	);
}
