import type { AccountInsights } from "@updatenight/types/account-insights";
import {
	AdminPage,
	AdminPageHeader,
} from "@updatenight/ui/components/admin/admin-page";
import { parseTimeZoneSetting } from "@updatenight/ui/lib/time-zone";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { QUIET_LINK } from "@/src/components/gallery/gallery-classes";
import { InsightsOverview } from "@/src/components/insights/insights-overview";
import { isNotFoundError } from "@/src/lib/api-error";
import {
	insightRangeOf,
	insightsApiPath,
	STAFF_INSIGHTS_PATH,
	staffInsightsPath,
	typedHandle,
} from "@/src/lib/insight-paths";
import { serverFetch } from "@/src/lib/server-api";
import { savedTimeZoneSetting } from "@/src/lib/viewer-time-zone";
import { AdminGate } from "../../two-step-gate";
import { isAdminViewer } from "../../viewer";

export const metadata: Metadata = { title: "Admin - Insights" };

/** The Insights page of one member, for staff. */
export default async function AdminMemberInsightsPage({
	params,
	searchParams,
}: {
	params: Promise<{ handle: string }>;
	searchParams: Promise<{ range?: string | string[] }>;
}) {
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const [{ handle: typed }, query, zone] = await Promise.all([
		params,
		searchParams,
		savedTimeZoneSetting(),
	]);
	const handle = typedHandle(typed);
	const back = (
		<Link className={QUIET_LINK} href={STAFF_INSIGHTS_PATH}>
			<ArrowLeft aria-hidden="true" className="size-4" />
			Another member
		</Link>
	);
	let insights: AccountInsights;
	try {
		insights = await serverFetch<AccountInsights>(
			insightsApiPath(
				insightRangeOf(query.range),
				parseTimeZoneSetting(zone)?.zone,
				handle
			)
		);
	} catch (error) {
		if (!isNotFoundError(error)) {
			throw error;
		}
		return (
			<AdminPage>
				<AdminPageHeader
					subtitle={`No member has the handle @${handle}.`}
					title="Insights"
				/>
				<p className="mt-6">{back}</p>
			</AdminPage>
		);
	}
	return (
		<AdminPage>
			<InsightsOverview
				basePath={staffInsightsPath(insights.handle)}
				breadcrumbs={back}
				insights={insights}
				own={false}
			/>
		</AdminPage>
	);
}
