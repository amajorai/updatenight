import type { FollowStats } from "@updatenight/types";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FollowStatsView } from "@/src/components/follows/follow-stats-view";
import { isNotFoundError } from "@/src/lib/api-error";
import { getServerSession } from "@/src/lib/auth-server";
import { statsDaysOf } from "@/src/lib/follows";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Your stats",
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
		// No profile yet: the portfolio is where one is made.
		if (isNotFoundError(error)) {
			redirect("/portfolio");
		}
		throw error;
	}
	return <FollowStatsView basePath="/portfolio/stats" stats={stats} />;
}
