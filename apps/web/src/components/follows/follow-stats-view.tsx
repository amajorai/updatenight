import type { FollowStats } from "@updatenight/types";
import {
	FollowersChart,
	ViewsChart,
} from "@updatenight/ui/components/follows/follow-stats-charts";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowLeft, BarChart3 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "@/src/components/community/empty-state";
import {
	PANEL,
	pillClass,
	QUIET_LINK,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import {
	FOLLOW_STATS_DAYS,
	followersPath,
	followPagePath,
	postStatsPath,
	statsRangeHref,
} from "@/src/lib/follows";

const number = new Intl.NumberFormat("en-US");
const n = (value: number) => number.format(value);

/** One number of a stats page, with its name and a note. */
export function Figure({
	label,
	note,
	value,
}: {
	label: string;
	note?: string;
	value: string;
}) {
	return (
		<div className="flex min-w-0 flex-col">
			<span className="font-medium text-[14px] text-foreground">{label}</span>
			{note && (
				<span className="mt-0.5 text-[13px] text-foreground/50 tabular-nums">
					{note}
				</span>
			)}
			<span className="mt-auto pt-3 text-[32px] text-foreground tabular-nums leading-none tracking-[-0.03em] sm:text-[38px]">
				{value}
			</span>
		</div>
	);
}

/** A titled part of a stats page. */
export function Section({
	children,
	title,
}: {
	children: ReactNode;
	title: string;
}) {
	return (
		<section className="mt-8">
			<h2 className={cn(SECTION_TITLE, "mb-3")}>{title}</h2>
			{children}
		</section>
	);
}

/**
 * The 7, 30 and 90 day links of a stats page. The range lives in the
 * address, so Back, Forward and a reload keep it.
 */
export function StatsRangeNav({
	basePath,
	days,
}: {
	basePath: string;
	days: number;
}) {
	return (
		<nav aria-label="Range" className="flex gap-1.5">
			{FOLLOW_STATS_DAYS.map((option) => (
				<Link
					aria-current={option === days ? "page" : undefined}
					className={pillClass(option === days, "tabular-nums")}
					href={statsRangeHref(basePath, option)}
					key={option}
				>
					{option} days
				</Link>
			))}
		</nav>
	);
}

/**
 * The stats a person or a publisher's team sees: followers over time, the
 * page views of their posts (or entries and stories), and what was viewed
 * most. The charts start on the first day with a follow or a view.
 */
export function FollowStatsView({
	basePath,
	stats,
}: {
	/** This page, without the range. */
	basePath: string;
	stats: FollowStats;
}) {
	const pagesWord =
		stats.kind === "person" ? "your posts" : "its entries and stories";
	const firstDay = stats.daily[0]?.date;
	const started =
		firstDay && stats.daily.length < stats.days
			? `From ${new Intl.DateTimeFormat("en-GB", {
					day: "numeric",
					month: "short",
					timeZone: "UTC",
				}).format(
					new Date(`${firstDay}T00:00:00Z`)
				)}, the first day with a follow or a view.`
			: null;
	// A figure or chart shows only once it has something to count.
	const hasFollows = stats.daily.some(
		(day) => day.followers > 0 || day.gained > 0 || day.lost > 0
	);
	const hasViews = stats.totals.views > 0;

	return (
		<PageShell width="narrow">
			<PageHeader
				actions={<StatsRangeNav basePath={basePath} days={stats.days} />}
				breadcrumbs={
					<Link
						className={QUIET_LINK}
						href={followPagePath(stats.kind, stats.key)}
					>
						<ArrowLeft aria-hidden="true" className="size-4" />
						{stats.name}
					</Link>
				}
				className="mb-6"
				subtitle={`Followers and page views of ${pagesWord}. Days are in Singapore time.`}
				title="Stats"
			/>

			{hasFollows || hasViews ? (
				<>
					<div
						className={cn(
							PANEL,
							"grid grid-cols-2 gap-x-6 gap-y-8",
							hasFollows && hasViews && "sm:grid-cols-4"
						)}
					>
						{hasFollows && (
							<>
								<Figure
									label="Followers"
									note="Now"
									value={n(stats.totals.followers)}
								/>
								<Figure
									label="New followers"
									note={`${n(stats.totals.lost)} left`}
									value={`+${n(stats.totals.gained)}`}
								/>
							</>
						)}
						{hasViews && (
							<>
								<Figure label="Views" value={n(stats.totals.views)} />
								<Figure
									label="Unique viewers"
									value={n(stats.totals.uniqueViewers)}
								/>
							</>
						)}
					</div>
					<p className="mt-3 text-[13.5px] text-foreground/50">
						{started ?? `The last ${stats.days} days.`}
					</p>
					{hasFollows && (
						<Section title="Followers">
							<div className={PANEL}>
								<FollowersChart daily={stats.daily} />
							</div>
						</Section>
					)}
					{hasViews && (
						<Section title="Views per day">
							<div className={PANEL}>
								<ViewsChart daily={stats.daily} />
							</div>
						</Section>
					)}
				</>
			) : (
				<EmptyState
					actionHref={followPagePath(stats.kind, stats.key)}
					actionLabel={`Back to ${stats.name}`}
					description={
						stats.kind === "person"
							? "Your stats start on the first day someone follows you or views your posts."
							: "Stats start on the first day someone follows this publisher or views its entries and stories."
					}
					icon={BarChart3}
					title={`No follows or views in the last ${stats.days} days`}
				/>
			)}

			{stats.top.length > 0 && (
				<Section title="Most viewed">
					<ol className={cn(PANEL, "flex flex-col gap-1 p-2 sm:p-3")}>
						{stats.top.map((item, index) => (
							<li className="flex items-start gap-3 px-3 py-2.5" key={item.id}>
								<span className="w-5 shrink-0 text-[14px] text-foreground/40 tabular-nums">
									{index + 1}
								</span>
								<span className="min-w-0 flex-1">
									<Link
										className="line-clamp-2 break-words font-medium text-[14.5px] text-foreground underline-offset-4 outline-none hover:underline focus-visible:underline"
										href={item.path}
									>
										{item.title}
									</Link>
									<span className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-foreground/50 tabular-nums">
										<span>
											{n(item.uniqueViewers)}{" "}
											{item.uniqueViewers === 1
												? "unique viewer"
												: "unique viewers"}
										</span>
										{/* A person's top pages are their posts, each with its own stats. */}
										{stats.kind === "person" &&
											item.path.startsWith("/posts/") && (
												<Link
													className="underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:underline"
													href={postStatsPath(item.id)}
												>
													Post stats
												</Link>
											)}
									</span>
								</span>
								<span className="shrink-0 text-[14px] text-foreground tabular-nums">
									{n(item.views)}
									<span className="text-foreground/45">
										{item.views === 1 ? " view" : " views"}
									</span>
								</span>
							</li>
						))}
					</ol>
				</Section>
			)}

			{stats.totals.followers > 0 && (
				<p className="mt-8">
					<Link
						className={QUIET_LINK}
						href={followersPath(stats.kind, stats.key)}
					>
						See all followers
					</Link>
				</p>
			)}
		</PageShell>
	);
}
