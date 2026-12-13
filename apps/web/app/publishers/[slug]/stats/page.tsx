import type { FollowStats } from "@updatenight/types";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FollowStatsView } from "@/src/components/follows/follow-stats-view";
import { ApiError } from "@/src/lib/api-error";
import { getServerSession } from "@/src/lib/auth-server";
import { followStatsPath, statsDaysOf } from "@/src/lib/follows";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Publisher stats",
};

/** A publisher's stats, for its team only; anyone else gets the 404. */
export default async function PublisherStatsPage({
	params,
	searchParams,
}: {
	params: Promise<{ slug: string }>;
	searchParams: Promise<{ days?: string | string[] }>;
}) {
	const [{ slug }, query] = await Promise.all([params, searchParams]);
	const basePath = followStatsPath("publisher", slug);
	const session = await getServerSession();
	if (!session) {
		redirect(`/login?redirect=${encodeURIComponent(basePath)}`);
	}
	const days = statsDaysOf(query.days);
	let stats: FollowStats;
	try {
		stats = await serverFetch<FollowStats>(
			`/api/follow-stats/publisher/${encodeURIComponent(slug)}?days=${days}`
		);
	} catch (error) {
		if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
			notFound();
		}
		throw error;
	}
	return <FollowStatsView basePath={basePath} stats={stats} />;
}
