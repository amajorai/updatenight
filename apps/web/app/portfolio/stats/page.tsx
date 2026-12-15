import type { FollowStats } from "@updatenight/types";
import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EmptyState } from "@/src/components/community/empty-state";
import { FollowStatsView } from "@/src/components/follows/follow-stats-view";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { isNotFoundError } from "@/src/lib/api-error";
import { getServerSession } from "@/src/lib/auth-server";
import { statsDaysOf } from "@/src/lib/follows";
import { placeName } from "@/src/lib/names";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: placeName("/portfolio/stats"),
};

export default async function PortfolioStatsPage({
	searchParams,
}: {
	searchParams: Promise<{ days?: string | string[] }>;
}) {
	const session = await getServerSession();
	if (!session) {
		redirect("/login?redirect=%2Fportfolio%2Fstats");
	}
	const days = statsDaysOf((await searchParams).days);
	let stats: FollowStats;
	try {
		stats = await serverFetch<FollowStats>(
			`/api/follow-stats/person?days=${days}`
		);
	} catch (error) {
		if (isNotFoundError(error)) {
			return (
				<PageShell width="narrow">
					<PageHeader
						className="mb-6"
						subtitle="Followers and page views of your posts over time."
						title={placeName("/portfolio/stats")}
					/>
					<EmptyState
						actionHref="/portfolio"
						actionLabel="Set up your profile"
						description="Create your public profile to start tracking followers and post views over time."
						icon={BarChart3}
						title="Set up your public profile to see stats"
					/>
				</PageShell>
			);
		}
		throw error;
	}
	return <FollowStatsView basePath="/portfolio/stats" stats={stats} />;
}
