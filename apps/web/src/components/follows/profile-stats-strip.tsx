import type { FollowStats } from "@updatenight/types";
import { ArrowUpRight, BarChart3 } from "lucide-react";
import Link from "next/link";
import { PANEL } from "@/src/components/gallery/gallery-classes";
import { followPagePath } from "@/src/lib/follows";

const countFormat = new Intl.NumberFormat("en-US");
const n = (value: number) => countFormat.format(value);

/**
 * Compact follower and post-view summary on /profile, linking straight to
 * /portfolio/stats so stats are one click from the profile page.
 */
export function ProfileStatsStrip({ stats }: { stats: FollowStats | null }) {
	if (!stats) {
		return (
			<div
				className={`${PANEL} mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}
			>
				<div className="flex items-center gap-3">
					<span className="grid size-9 shrink-0 place-items-center rounded-xl bg-frame text-foreground/70">
						<BarChart3 aria-hidden="true" className="size-4" />
					</span>
					<div>
						<p className="font-medium text-[14.5px] text-foreground">
							Views and follower stats
						</p>
						<p className="text-[13.5px] text-foreground/55">
							Set up your public profile to track followers and post views over
							time.
						</p>
					</div>
				</div>
				<Link
					className="inline-flex shrink-0 items-center gap-1.5 font-medium text-[14px] text-foreground underline-offset-4 hover:underline"
					href="/portfolio"
				>
					Set up profile
					<ArrowUpRight aria-hidden="true" className="size-4" />
				</Link>
			</div>
		);
	}

	return (
		<section
			aria-label="Views and follower stats"
			className={`${PANEL} mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between`}
		>
			<div className="grid grid-cols-3 gap-4 sm:flex sm:items-baseline sm:gap-8">
				<div>
					<p className="text-[12.5px] text-foreground/50">Followers</p>
					<p className="mt-0.5 font-display text-[24px] text-foreground tabular-nums leading-none">
						{n(stats.totals.followers)}
						{stats.totals.gained > 0 && (
							<span className="ml-1.5 font-sans text-[12.5px] text-emerald-600 dark:text-emerald-400">
								+{n(stats.totals.gained)}
							</span>
						)}
					</p>
				</div>
				<div>
					<p className="text-[12.5px] text-foreground/50">
						Views ({stats.days}d)
					</p>
					<p className="mt-0.5 font-display text-[24px] text-foreground tabular-nums leading-none">
						{n(stats.totals.views)}
					</p>
				</div>
				<div>
					<p className="text-[12.5px] text-foreground/50">Unique viewers</p>
					<p className="mt-0.5 font-display text-[24px] text-foreground tabular-nums leading-none">
						{n(stats.totals.uniqueViewers)}
					</p>
				</div>
			</div>
			<div className="flex flex-wrap items-center gap-4">
				<Link
					className="inline-flex items-center gap-1.5 font-medium text-[14px] text-foreground underline-offset-4 hover:underline"
					href="/portfolio/stats"
				>
					<BarChart3 aria-hidden="true" className="size-4 text-foreground/60" />
					View charts
					<ArrowUpRight aria-hidden="true" className="size-4" />
				</Link>
				{stats.key && (
					<Link
						className="text-[13.5px] text-foreground/55 underline-offset-4 hover:text-foreground hover:underline"
						href={followPagePath("person", stats.key)}
					>
						Public profile
					</Link>
				)}
			</div>
		</section>
	);
}
