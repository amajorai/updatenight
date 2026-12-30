import type { PostInsights, PostStats } from "@updatenight/types";
import { ViewsChart } from "@updatenight/ui/components/follows/follow-stats-charts";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import {
	MetricList,
	PrivateNote,
} from "@/src/components/community/insights/metric-list";
import { PostActivityButton } from "@/src/components/community/insights/post-activity";
import { PostViewsChart } from "@/src/components/community/insights/post-insights-card";
import {
	Figure,
	Section,
	StatsRangeNav,
} from "@/src/components/follows/follow-stats-view";
import { PANEL, QUIET_LINK } from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { INSIGHTS_PATH } from "@/src/lib/insight-paths";
import { count, counted } from "@/src/lib/insight-text";
import { POST_CHART, POST_METRICS } from "@/src/lib/post-insights";

/** One post's insights next to the list of posts on the Insights page. */
export function InsightPostView({
	basePath,
	insights,
	stats,
}: {
	/** This page, without the range. */
	basePath: string;
	insights: PostInsights;
	stats: PostStats;
}) {
	const { totals } = stats;
	return (
		<>
			<PageHeader
				actions={<PostActivityButton id={insights.id} preview={stats.title} />}
				breadcrumbs={
					<Link className={QUIET_LINK} href={INSIGHTS_PATH}>
						<ArrowLeft aria-hidden="true" className="size-4" />
						Overview
					</Link>
				}
				className="mb-6"
				subtitle="How this post does next to your usual one."
				title="Post insights"
			/>
			<Link
				className="mb-6 line-clamp-3 break-words rounded-md text-[15px] text-foreground/70 leading-relaxed outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				href={stats.path}
			>
				{stats.title}
			</Link>
			<div className={PANEL}>
				<MetricList
					items={POST_METRICS}
					metrics={insights.metrics}
					tiles
					typicalLabel={POST_CHART.typical}
				/>
			</div>
			<div className="mt-3">
				<PrivateNote />
			</div>
			<Section title="Views over time">
				<div className={PANEL}>
					<PostViewsChart insights={insights} />
				</div>
			</Section>
			<Section title="Views per day">
				<div className="mb-4">
					<StatsRangeNav basePath={basePath} days={stats.days} />
				</div>
				{totals.views > 0 ? (
					<div className={cn(PANEL, "space-y-8")}>
						<div className="grid grid-cols-2 gap-x-6">
							<Figure label="Views" value={count(totals.views)} />
							<Figure
								label="Unique viewers"
								value={count(totals.uniqueViewers)}
							/>
						</div>
						<ViewsChart
							daily={stats.daily.map((day) => ({
								...day,
								followers: 0,
								gained: 0,
								lost: 0,
							}))}
						/>
					</div>
				) : (
					<p className="text-[14px] text-foreground/55">
						No views in the last {stats.days} days,{" "}
						{counted(totals.allTimeViews, "view", "views")} in all.
					</p>
				)}
				<p className="mt-3 text-[13.5px] text-foreground/50">
					Days are in Singapore time.
				</p>
			</Section>
		</>
	);
}
