import type {
	BuildEvent,
	CommunityPost,
	PageResult,
	PublicBuilderProfile,
	ShowcaseProject,
} from "@updatenight/types";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { FeedClient } from "@/src/components/community/feed-client";
import { HomeRail } from "@/src/components/community/home-rail";
import { NetworkLayout } from "@/src/components/network-layout";
import { getServerSession } from "@/src/lib/auth-server";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = {
	title: "Explore software and meet the people building it",
	description:
		"Discover software projects, follow build updates, find talented builders, and join the next challenge.",
};

interface ToolItem {
	name: string;
	slug: string;
	tagline: string;
}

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

export default async function ExplorePage({
	searchParams,
}: {
	searchParams: Promise<{ sort?: string }>;
}) {
	const params = await searchParams;
	const sort = params.sort === "trending" ? "trending" : "recent";
	const session = await getServerSession();
	const [feed, projects, talent, events, tools, portfolio] = await Promise.all([
		fetchPage<CommunityPost>(`/api/community/feed?sort=${sort}&limit=20`),
		fetchPage<ShowcaseProject>("/api/community/projects?limit=4"),
		fetchPage<PublicBuilderProfile>(
			"/api/community/talent?limit=3&openToWork=true"
		),
		fetchPage<BuildEvent>("/api/community/events?limit=3&window=upcoming"),
		fetchPage<ToolItem>("/api/entries?kind=tool&limit=4"),
		session ? fetchPortfolio() : Promise.resolve([]),
	]);

	const hasRightRailContent =
		events.items.length > 0 ||
		talent.items.length > 0 ||
		projects.items.length > 0 ||
		tools.items.length > 0;
	const rightRail: ReactNode = hasRightRailContent ? (
		<HomeRail
			events={events.items}
			profiles={talent.items}
			projects={projects.items}
			tools={tools.items}
		/>
	) : null;

	return (
		<NetworkLayout active="explore" rightRail={rightRail}>
			<FeedClient
				initialPosts={feed.items}
				initialSort={sort}
				projects={portfolio}
			/>
		</NetworkLayout>
	);
}
