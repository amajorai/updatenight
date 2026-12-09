import type {
	BuildEvent,
	CommunityPost,
	PageResult,
	PublicBuilderProfile,
	ShowcaseProject,
} from "@updatenight/types";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AgentOnboardingCard } from "@/src/components/agent-onboarding/agent-onboarding-button";
import { FeedClient } from "@/src/components/community/feed-client";
import { HomeRail } from "@/src/components/community/home-rail";
import { NetworkLayout } from "@/src/components/network-layout";
import type { NewsStory } from "@/src/components/news/news-card";
import { getServerSession } from "@/src/lib/auth-server";
import { FEED_NEWS_PAGE, FEED_POSTS_PAGE } from "@/src/lib/feed-mix";
import { homeMetadata } from "@/src/lib/seo/pages";
import { serverFetch } from "@/src/lib/server-api";
import {
	accountClosedWelcome,
	showWelcomeBanner,
	WELCOME_COOKIE,
} from "@/src/lib/welcome";

export const generateMetadata = homeMetadata;

interface ToolItem {
	name: string;
	ogImage?: string;
	slug: string;
	tagline: string;
}

/** How many tools the rail lists; the banner shows pictures of the next ones. */
const RAIL_TOOLS = 4;
const BANNER_TOOLS = 4;

function emptyPageResult<T>(): PageResult<T> {
	return { items: [], limit: 0, page: 1, total: 0 };
}

async function fetchPage<T>(path: string): Promise<PageResult<T>> {
	try {
		return await serverFetch<PageResult<T>>(path);
	} catch {
		return emptyPageResult<T>();
	}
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
	const sort = params.sort === "trending" ? "trending" : "recent";
	const session = await getServerSession();
	// The banner that says what Update Night is, until it is closed in this
	// browser or by the signed-in account on any device.
	const welcome = showWelcomeBanner({
		closedByAccount: accountClosedWelcome(session),
		closedInBrowser: (await cookies()).has(WELCOME_COOKIE),
	});
	const [feed, news, projects, talent, events, tools, portfolio] =
		await Promise.all([
			fetchPage<CommunityPost>(
				`/api/community/feed?sort=${sort}&limit=${FEED_POSTS_PAGE}`
			),
			fetchPage<NewsStory>(`/api/news?limit=${FEED_NEWS_PAGE}`),
			fetchPage<ShowcaseProject>("/api/community/projects?limit=4"),
			fetchPage<PublicBuilderProfile>(
				"/api/community/talent?limit=3&openToWork=true"
			),
			fetchPage<BuildEvent>("/api/community/events?limit=3&window=upcoming"),
			fetchPage<ToolItem>(
				`/api/entries?kind=tool&limit=${RAIL_TOOLS + BANNER_TOOLS * 2}`
			),
			session ? fetchPortfolio() : Promise.resolve([]),
		]);

	const railTools = tools.items.slice(0, RAIL_TOOLS);
	// The banner shows real tools with a real picture, never the ones the rail
	// already lists beside it.
	const bannerTools = tools.items
		.slice(RAIL_TOOLS)
		.filter((tool) => tool.ogImage)
		.slice(0, BANNER_TOOLS)
		.map(({ name, ogImage, slug }) => ({
			href: `/tools/${slug}`,
			image: ogImage as string,
			name,
		}));

	const hasRightRailContent =
		events.items.length > 0 ||
		talent.items.length > 0 ||
		projects.items.length > 0 ||
		railTools.length > 0;
	const rightRail: ReactNode = (
		<>
			<AgentOnboardingCard />
			{hasRightRailContent && (
				<HomeRail
					events={events.items}
					profiles={talent.items}
					projects={projects.items}
					tools={railTools}
				/>
			)}
		</>
	);

	return (
		<NetworkLayout active="home" rightRail={rightRail}>
			{/* Under 1024px there is no rail and no right column: the
			    invitation to onboard an agent sits over the feed. */}
			<AgentOnboardingCard className="mb-4 lg:hidden" layout="row" />
			<FeedClient
				initialPosts={feed.items}
				initialSort={sort}
				news={news.items}
				projects={portfolio}
				viewer={
					session
						? {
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
