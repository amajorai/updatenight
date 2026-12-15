import type { PostStats } from "@updatenight/types";
import { ViewsChart } from "@updatenight/ui/components/follows/follow-stats-charts";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowLeft, Eye } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import { PANEL, QUIET_LINK } from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { followStatsPath } from "@/src/lib/follows";
import { Figure, Section, StatsRangeNav } from "./follow-stats-view";

const number = new Intl.NumberFormat("en-US");
const n = (value: number) => number.format(value);
const views = (value: number) =>
	`${n(value)} ${value === 1 ? "view" : "views"}`;

/**
 * The stats of one post, for its author: how often its page was opened and
 * by how many people, per day. The chart starts on its first day with a view.
 */
export function PostStatsView({
	basePath,
	stats,
}: {
	/** This page, without the range. */
	basePath: string;
	stats: PostStats;
}) {
	const { totals } = stats;
	const firstDay = stats.daily[0]?.date;
	const started =
		firstDay && stats.daily.length < stats.days
			? `From ${new Intl.DateTimeFormat("en-GB", {
					day: "numeric",
					month: "short",
					timeZone: "UTC",
				}).format(
					new Date(`${firstDay}T00:00:00Z`)
				)}, its first day with a view.`
			: null;

	return (
		<PageShell width="narrow">
			<PageHeader
				actions={<StatsRangeNav basePath={basePath} days={stats.days} />}
				breadcrumbs={
					<Link className={QUIET_LINK} href={stats.path}>
						<ArrowLeft aria-hidden="true" className="size-4" />
						Your post
					</Link>
				}
				className="mb-6"
				subtitle="Page views of this post. Days are in Singapore time."
				title="Post stats"
			/>
			<p className="mb-6 line-clamp-3 break-words text-[15px] text-foreground/70 leading-relaxed">
				{stats.title}
			</p>

			{totals.views > 0 ? (
				<>
					<div
						className={cn(
							PANEL,
							"grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3"
						)}
					>
						<Figure label="Views" value={n(totals.views)} />
						<Figure label="Unique viewers" value={n(totals.uniqueViewers)} />
						<Figure label="All time views" value={n(totals.allTimeViews)} />
					</div>
					<p className="mt-3 text-[13.5px] text-foreground/50">
						{started ?? `The last ${stats.days} days.`}
					</p>
					<Section title="Views per day">
						<div className={PANEL}>
							<ViewsChart
								daily={stats.daily.map((day) => ({
									...day,
									followers: 0,
									gained: 0,
									lost: 0,
								}))}
							/>
						</div>
					</Section>
				</>
			) : (
				<EmptyState
					actionHref={stats.path}
					actionLabel="Back to the post"
					description={
						totals.allTimeViews > 0
							? `It has ${views(totals.allTimeViews)} in all, none in this range.`
							: "Its stats start on the first day someone opens the post."
					}
					icon={Eye}
					title={`No views in the last ${stats.days} days`}
				/>
			)}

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
