import type { PostInsights } from "@updatenight/types";
import { CompareChart } from "@updatenight/ui/components/follows/compare-chart";
import { cn } from "@updatenight/ui/lib/utils";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { PANEL, SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import { postStatsPath } from "@/src/lib/follows";
import { POST_CHART, POST_METRICS } from "@/src/lib/post-insights";
import { MetricList, PrivateNote } from "./metric-list";

/** The views of a post so far against its author's usual post. */
export function PostViewsChart({ insights }: { insights: PostInsights }) {
	if (insights.series.length === 0) {
		return (
			<p className="text-[13.5px] text-foreground/55">
				The chart covers the first 90 days of a post.
			</p>
		);
	}
	return <CompareChart labels={POST_CHART} points={insights.series} />;
}

/** How a post does, on its page, for its author only. */
export function PostInsightsCard({ insights }: { insights: PostInsights }) {
	return (
		<section aria-label="Insights" className={cn(PANEL, "space-y-4 sm:p-5")}>
			<header className="space-y-1">
				<h2 className={SECTION_TITLE}>Insights</h2>
				<PrivateNote />
			</header>
			<MetricList
				items={POST_METRICS}
				metrics={insights.metrics}
				typicalLabel={POST_CHART.typical}
			/>
			<div className="space-y-2.5 border-foreground/10 border-t pt-4">
				<h3 className="font-medium text-[14px] text-foreground">
					Views over time
				</h3>
				<PostViewsChart insights={insights} />
			</div>
			<Link
				className="flex items-center justify-between rounded-lg font-medium text-[14px] text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
				href={postStatsPath(insights.id)}
			>
				See all insights
				<ChevronRight aria-hidden="true" className="size-4" />
			</Link>
		</section>
	);
}
