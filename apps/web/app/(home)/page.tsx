import type {
	BuildEvent,
	CommunityPost,
	PageResult,
	PublicBuilderProfile,
	ShowcaseProject,
} from "@updatenight/types";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AgentOnboardingCard } from "@/src/components/agent-onboarding/agent-onboarding-card";
import { HomeFeed } from "@/src/components/community/home-feed";
import { HomeRail } from "@/src/components/community/home-rail";
import { NetworkLayout } from "@/src/components/network-layout";
import type { NewsStory } from "@/src/components/news/news-card";
import { ONBOARD_CARD_COOKIE } from "@/src/lib/agent-onboarding-card";
import { type ApiEntry, toEntry } from "@/src/lib/directory-entries";
import { FEED_ISSUES_PATH, feedIssues } from "@/src/lib/feed-issues";
import { FEED_NEWS_PAGE, FEED_POSTS_PAGE } from "@/src/lib/feed-mix";
import {
	FOR_YOU_COOKIE,
	feedSort,
	postsSort,
	TRENDING_STATUS_PATH,
	trendingShown,
} from "@/src/lib/feed-sort";
import {
	type ActiveSponsorship,
	type NewsOutlet,
	type NewsTopic,
	pickRailSponsor,
	publicJson,
	type RailEntry,
	starredEntries,
	topOutlets,
	weekTopics,
} from "@/src/lib/home-rail-data";
import { homeMetadata } from "@/src/lib/seo/pages";
import { serverFetch } from "@/src/lib/server-api";
import { getSessionIfKnown } from "@/src/lib/session-if-known";
import {
	accountClosedWelcome,
	showWelcomeBanner,
	WELCOME_COOKIE,
} from "@/src/lib/welcome";

export const generateMetadata = homeMetadata;

/** A tool as the list API gives it: a rail row and a carousel slide. */
type ToolItem = ApiEntry & RailEntry;

/** How many tools the rail lists; the banner turns through the next ones. */
const RAIL_TOOLS = 4;
const BANNER_TOOLS = 4;
/** Rows of the news sources and most starred blocks of the right column. */
const RAIL_ROWS = 3;

function emptyPageResult<T>(): PageResult<T> {
	return { items: [], limit: 0, page: 1, total: 0 };
}

/** The rows of a page, or null when it could not be read. */
async function fetchRows<T>(path: string): Promise<T[] | null> {
	try {
		return (await serverFetch<PageResult<T>>(path)).items;
	} catch {
		return null;
	}
}

/** The rows of a block that leaves itself out when there are none. */
async function rowsOrNone<T>(path: string): Promise<T[]> {
	return (await fetchRows<T>(path)) ?? [];
}

/** A list answer as a list, whatever came back. */
function asList<T>(value: T[] | undefined): T[] {
	return Array.isArray(value) ? value : [];
}

async function fetchPortfolio(): Promise<ShowcaseProject[]> {
	try {
		const result = await serverFetch<{ projects: ShowcaseProject[] }>(
			"/api/community/profile/self"
		);
		return result.projects;
	} catch {
		return [];
	}
}

export default async function HomePage({
	searchParams,
}: {
	searchParams: Promise<{ sort?: string }>;
}) {
	const params = await searchParams;
	const cookieStore = await cookies();
	// Once the person has set what For you follows, it leads the tabs and
	// the feed opens on it.
	const forYouFirst = cookieStore.has(FOR_YOU_COOKIE);
	// Trending shows only when the API ranks enough to fill it. Decided here,
	// so the tab never flashes in or out; when the API cannot say, it hides.
	const [session, trending] = await Promise.all([
		getSessionIfKnown(),
		publicJson<unknown>(TRENDING_STATUS_PATH, null).then(trendingShown),
	]);
	const sort = feedSort(params.sort, forYouFirst, trending);
	// The banner that says what Update Night is, until it is closed in this
	// browser or by the signed-in account on any device.
	const welcome = showWelcomeBanner({
		closedByAccount: accountClosedWelcome(session),
		closedInBrowser: cookieStore.has(WELCOME_COOKIE),
	});
	// The MCP, skill and CLI card, until it is hidden in this browser. Without
	// a right column the feed shows it, so the drawer of the panel does not.
	const onboardCard = !cookieStore.has(ONBOARD_CARD_COOKIE);
	const [
		feed,
		news,
		projects,
		talent,
		events,
		tools,
		portfolio,
		sponsorships,
		outlets,
		topics,
		starred,
		issues,
	] = await Promise.all([
		fetchRows<CommunityPost>(
			`/api/community/feed?sort=${postsSort(sort)}&limit=${FEED_POSTS_PAGE}`
		),
		fetchRows<NewsStory>(`/api/news?limit=${FEED_NEWS_PAGE}`),
		rowsOrNone<ShowcaseProject>("/api/community/projects?limit=4"),
		rowsOrNone<PublicBuilderProfile>(
			"/api/community/talent?limit=3&openToWork=true"
		),
		rowsOrNone<BuildEvent>("/api/community/events?limit=3&window=upcoming"),
		rowsOrNone<ToolItem>(
			`/api/entries?kind=tool&limit=${RAIL_TOOLS + BANNER_TOOLS * 2}`
		),
		session ? fetchPortfolio() : Promise.resolve([]),
		publicJson<ActiveSponsorship[]>("/api/sponsorships/active", []),
		publicJson<NewsOutlet[]>("/api/brands?kind=outlets", []),
		publicJson<{ items: NewsTopic[] }>("/api/news/categories?days=7", {
			items: [],
		}),
		publicJson<PageResult<RailEntry>>(
			`/api/entries?sort=stars&limit=${RAIL_ROWS * 2}`,
			emptyPageResult<RailEntry>()
		),
		publicJson<unknown>(FEED_ISSUES_PATH, null),
	]);

	const railTools = tools.slice(0, RAIL_TOOLS);
	// The banner shows real tools with a real picture, never the ones the rail
	// already lists beside it.
	const bannerTools = tools
		.slice(RAIL_TOOLS)
		.filter((tool) => tool.ogImage)
		.slice(0, BANNER_TOOLS)
		.map(toEntry);

	// Every block of the right column leaves itself out when its list is
	// empty. The sponsor card shows a paid sponsor; with no sponsor it offers
	// the place only while the advertising plans are on (ads-flag).
	const rightRail: ReactNode = (
		<>
			{onboardCard && (
				<AgentOnboardingCard className="hidden xl:block" welcome={welcome} />
			)}
			<HomeRail
				events={events}
				outlets={topOutlets(asList(outlets), RAIL_ROWS)}
				profiles={talent}
				projects={projects}
				sponsor={pickRailSponsor(asList(sponsorships))}
				starred={starredEntries(asList(starred.items), RAIL_ROWS)}
				tools={railTools}
				topics={weekTopics(asList(topics.items))}
			/>
		</>
	);

	return (
		<NetworkLayout active="home" rightRail={rightRail}>
			<HomeFeed
				forYouFirst={forYouFirst}
				initialPosts={feed}
				initialSort={sort}
				issues={feedIssues(issues, Date.now())}
				news={news}
				onboardCard={onboardCard}
				projects={portfolio}
				trending={trending}
				viewer={
					session
						? {
								id: session.user.id,
								image: session.user.image,
								name: session.user.name || session.user.email,
							}
						: null
				}
				welcome={welcome ? { picks: bannerTools } : null}
			/>
		</NetworkLayout>
	);
}
