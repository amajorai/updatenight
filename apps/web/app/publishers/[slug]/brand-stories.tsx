import { EmptyState } from "@updatenight/ui/components/empty";
import { Newspaper } from "lucide-react";
import Link from "next/link";
import { ErrorState } from "@/src/components/error-state";
import {
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { InfiniteList } from "@/src/components/infinite-list";
import { NewsCard, type NewsStory } from "@/src/components/news/news-card";
import { PageShell } from "@/src/components/page-shell";
import { BUILD_ID } from "@/src/lib/fresh/build-id";
import {
	STORIES_PAGE_SIZE,
	storiesHref,
	storyPages,
} from "@/src/lib/publisher-counts";
import { serverFetch } from "@/src/lib/server-api";
import { loadStoriesPage } from "./actions";

interface StoriesPage {
	items: NewsStory[];
	total: number;
}

/** One page of a publisher's published stories; null when the API fails. */
async function fetchStories(
	slug: string,
	page: number
): Promise<StoriesPage | null> {
	const query = new URLSearchParams({
		limit: String(STORIES_PAGE_SIZE),
		page: String(page),
	});
	try {
		return await serverFetch<StoriesPage>(
			`/api/brands/${encodeURIComponent(slug)}/news?${query}`
		);
	} catch {
		// null, not an empty page, so a failed call never looks like "no stories".
		return null;
	}
}

interface ViewProps {
	/** When the list was opened; later pages leave out newer stories. */
	asOf?: string;
	/** The publisher's published stories, as its profile counts them. */
	count: number;
	/** The page asked for; null when it could not be loaded. */
	data: StoriesPage | null;
	page: number;
	slug: string;
}

function StoriesBody({ asOf, count, data, page, slug }: ViewProps) {
	if (page > storyPages(count)) {
		return (
			<EmptyState
				action={
					<Link className={SECONDARY_ACTION} href={storiesHref(slug, 1)}>
						Newest stories
					</Link>
				}
				description="This page is past the last one."
				icon={<Newspaper aria-hidden="true" className="size-5" />}
				title="No stories on this page"
			/>
		);
	}
	if (!data) {
		return (
			<ErrorState description="We could not load these stories right now. The problem is on our side. Try again in a moment." />
		);
	}
	return (
		<InfiniteList
			className="grid grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-3"
			loadPage={loadStoriesPage.bind(null, BUILD_ID, slug, asOf)}
			nextHref={storiesHref(slug, page + 1)}
			noun="stories"
			page={page}
			pages={storyPages(data.total)}
		>
			{data.items.map((story) => (
				<NewsCard headingLevel="h3" key={story._id} story={story} />
			))}
		</InfiniteList>
	);
}

/**
 * A publisher's news stories in the layout of the news page, under a small
 * heading. Renders nothing for a publisher without stories.
 */
export function BrandStoriesView(props: ViewProps) {
	if (props.count === 0) {
		return null;
	}
	return (
		<PageShell className="pt-2 pb-16 sm:px-8">
			<section aria-labelledby="publisher-stories">
				<h2 className={`mb-4 ${SECTION_TITLE}`} id="publisher-stories">
					Stories
				</h2>
				<StoriesBody {...props} />
			</section>
		</PageShell>
	);
}

/** Loads the asked page of stories (none past the last page) and shows it. */
export async function BrandStories({
	count,
	page,
	slug,
}: {
	count: number;
	page: number;
	slug: string;
}) {
	if (count === 0) {
		return null;
	}
	const asOf = new Date().toISOString();
	const data = page > storyPages(count) ? null : await fetchStories(slug, page);
	return (
		<BrandStoriesView
			asOf={asOf}
			count={count}
			data={data}
			page={page}
			slug={slug}
		/>
	);
}
