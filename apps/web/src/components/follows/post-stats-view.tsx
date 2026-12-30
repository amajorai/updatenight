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
import { PANEL, QUIET_LINK } from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { followStatsPath } from "@/src/lib/follows";
import { POST_CHART, POST_METRICS } from "@/src/lib/post-insights";
import { Figure, Section, StatsRangeNav } from "./follow-stats-view";

const number = new Intl.NumberFormat("en-US");
const n = (value: number) => number.format(value);
const views = (value: number) =>
	`${n(value)} ${value === 1 ? "view" : "views"}`;

/** What the range below the chart covers. */
function rangeNote(stats: PostStats): string {
	const { totals } = stats;
	if (totals.views === 0) {
		return totals.allTimeViews > 0
			? `No views in the last ${stats.days} days, ${views(totals.allTimeViews)} in all.`
			: "This starts on the first day someone opens the post.";
	}
	const firstDay = stats.daily[0]?.date;
	if (!firstDay || stats.daily.length >= stats.days) {
		return `The last ${stats.days} days. Days are in Singapore time.`;
	}
	const from = new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "short",
		timeZone: "UTC",
	}).format(new Date(`${firstDay}T00:00:00Z`));
	return `From ${from}, its first day with a view. Days are in Singapore time.`;
}

/**
 * All insights of one post, for its author: its numbers and its views next
 * to the author's usual post, who liked it, and its views per day.
 */
export function PostStatsView({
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
		<PageShell width="narrow">
			<PageHeader
				actions={<PostActivityButton id={insights.id} preview={stats.title} />}
				breadcrumbs={
					<Link className={QUIET_LINK} href={stats.path}>
						<ArrowLeft aria-hidden="true" className="size-4" />
						Your post
					</Link>
				}
				className="mb-6"
				subtitle="How this post does next to your usual one."
				title="Post insights"
			/>
			<p className="mb-6 line-clamp-3 break-words text-[15px] text-foreground/70 leading-relaxed">
				{stats.title}
			</p>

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
				{insights.typicalOf > 0 && (
					<p className="mt-3 text-[13.5px] text-foreground/60">
						Your typical post is the middle of your last {insights.typicalOf}{" "}
						posts at the same age.
					</p>
				)}
			</Section>

			<Section title="Views per day">
				<div className="mb-4">
					<StatsRangeNav basePath={basePath} days={stats.days} />
				</div>
				{totals.views > 0 && (
					<div className={cn(PANEL, "space-y-8")}>
						<div className="grid grid-cols-2 gap-x-6">
							<Figure label="Views" value={n(totals.views)} />
							<Figure label="Unique viewers" value={n(totals.uniqueViewers)} />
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
				)}
				<p className="mt-3 text-[13.5px] text-foreground/60">
					{rangeNote(stats)}
				</p>
			</Section>

			<p className="mt-8">
				<Link
					className={QUIET_LINK}
					href={followStatsPath("person", stats.handle)}
				>
					All your stats
				</Link>
			</p>
		</PageShell>
	);
}
