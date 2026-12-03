import { EmptyState } from "@updatenight/ui/components/empty";
import { Newspaper } from "lucide-react";
import { ListingError } from "@/src/components/listing-error";
import {
	NewsCard,
	NewsLead,
	type NewsStory,
} from "@/src/components/news/news-card";
import {
	type NewsCategoryCount,
	NewsFilters,
	NewsPager,
	newsHref,
} from "@/src/components/news/news-filters";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { ListShare } from "@/src/components/share/list-share";
import { NEWS_CATEGORY_LABELS } from "@/src/lib/news";
import { newsListMetadata } from "@/src/lib/seo/pages";
import { serverFetch } from "@/src/lib/server-api";

export const generateMetadata = newsListMetadata;

const SUBTITLE =
	"What shipped, what changed and what people are arguing about. Newest first.";

// One top story and a grid of 48, which fills rows of two, three and four.
const PAGE_SIZE = 49;
const DAYS = 365;

interface NewsPageData {
	categories: NewsCategoryCount[];
	stories: NewsStory[];
	total: number;
}

async function fetchNews(
	category: string | undefined,
	page: number
): Promise<NewsPageData | null> {
	const query = new URLSearchParams({
		days: String(DAYS),
		limit: String(PAGE_SIZE),
		page: String(page),
	});
	if (category) {
		query.set("category", category);
	}
	try {
		const [list, counts] = await Promise.all([
			serverFetch<{ items: NewsStory[]; total: number }>(`/api/news?${query}`),
			// The filter is extra: the page still shows the news without it.
			serverFetch<{ items: NewsCategoryCount[] }>(
				`/api/news/categories?days=${DAYS}`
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

function pageNumber(value: string | undefined): number {
	const page = Number(value);
	return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

export default async function NewsPage({
	searchParams,
}: {
	searchParams: Promise<{ category?: string; page?: string }>;
}) {
	const params = await searchParams;
	const category =
		params.category && NEWS_CATEGORY_LABELS[params.category]
			? params.category
			: undefined;
	const page = pageNumber(params.page);
	const data = await fetchNews(category, page);
	if (!data) {
		return <ListingError subtitle={SUBTITLE} title="News" />;
	}

	const { categories, stories, total } = data;
	// The top story is the newest one that has a picture.
	const lead = stories.find((story) => story.image);
	const rest = lead ? stories.filter((story) => story !== lead) : stories;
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
					{lead && <NewsLead story={lead} />}
					<div className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
						{rest.map((story) => (
							<NewsCard key={story._id} story={story} />
						))}
					</div>
					<NewsPager
						hrefFor={(next) => newsHref(category, next)}
						page={page}
						pages={Math.ceil(total / PAGE_SIZE)}
					/>
				</>
			)}
			<ListShare path="/news" title="AI and developer news" />
		</PageShell>
	);
}
