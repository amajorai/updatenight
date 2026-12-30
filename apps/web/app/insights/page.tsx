import type { AccountInsights } from "@updatenight/types/account-insights";
import { parseTimeZoneSetting } from "@updatenight/ui/lib/time-zone";
import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EmptyState } from "@/src/components/community/empty-state";
import { InsightsOverview } from "@/src/components/insights/insights-overview";
import { PageHeader } from "@/src/components/page-header";
import { isNotFoundError } from "@/src/lib/api-error";
import { getServerSession } from "@/src/lib/auth-server";
import {
	INSIGHTS_PATH,
	insightRangeOf,
	insightsApiPath,
} from "@/src/lib/insight-paths";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";
import { savedTimeZoneSetting } from "@/src/lib/viewer-time-zone";

export const metadata: Metadata = { robots: NO_INDEX, title: "Insights" };

/** The numbers of the signed-in account, for nobody else. */
export default async function InsightsPage({
	searchParams,
}: {
	searchParams: Promise<{ range?: string | string[] }>;
}) {
	const session = await getServerSession();
	if (!session) {
		redirect("/login?redirect=%2Finsights");
	}
	const [query, zone] = await Promise.all([
		searchParams,
		savedTimeZoneSetting(),
	]);
	let insights: AccountInsights;
	try {
		insights = await serverFetch<AccountInsights>(
			insightsApiPath(
				insightRangeOf(query.range),
				parseTimeZoneSetting(zone)?.zone
			)
		);
	} catch (error) {
		if (!isNotFoundError(error)) {
			throw error;
		}
		return (
			<>
				<PageHeader
					className="mb-6"
					subtitle="How your posts and your profile do."
					title="Insights"
				/>
				<EmptyState
					actionHref="/people/me"
					actionLabel="Set up your profile"
					description="Views, followers and likes are counted for your profile and your posts. Set up your profile to start."
					icon={BarChart3}
					title="No profile yet"
				/>
			</>
		);
	}
	return <InsightsOverview basePath={INSIGHTS_PATH} insights={insights} />;
}
