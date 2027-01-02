import type { IssueSummary } from "@updatenight/types/newsletter";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { IssueBanner } from "@/src/components/newsletter/issue-banner";
import {
	issueHref,
	KIND_LABELS,
} from "@/src/components/newsletter/issue-format";
import { TimeAgo } from "@/src/components/time-ago";
import { FEED_ROW, FEED_ROW_HEAD } from "./feed-row-classes";

/**
 * A sent newsletter issue in the home feed, as a row like a story: our own
 * mark where the source's picture would be, then the subject and the line
 * under it. The whole row opens the issue on the site.
 */
export function FeedIssueCard({ issue }: { issue: IssueSummary }) {
	return (
		<article
			className={cn(
				FEED_ROW,
				"group/row transition-colors duration-200 hover:bg-frame/60"
			)}
		>
			<span
				aria-hidden="true"
				className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-frame transition-colors duration-200 group-hover/row:bg-frame-hover"
			>
				{/* biome-ignore lint/performance/noImgElement: a small static SVG */}
				<img
					alt=""
					className="size-6 invert dark:invert-0"
					height={24}
					src="/logo.svg"
					width={24}
				/>
			</span>
			<div className="min-w-0 flex-1">
				<div className={FEED_ROW_HEAD}>
					<span className="truncate font-semibold text-foreground">
						Update Night
					</span>
					<span className="inline-flex h-5 shrink-0 items-center rounded-full bg-frame px-2 font-medium text-[11.5px] text-foreground/65 transition-colors duration-200 group-hover/row:bg-frame-hover">
						{KIND_LABELS[issue.kind]}
					</span>
					{issue.sentAt && (
						<TimeAgo
							className="text-[14px] text-foreground/60"
							value={issue.sentAt}
						/>
					)}
				</div>
				<h3 className="mt-1.5 line-clamp-3 min-w-0 text-pretty font-semibold text-[16px] text-foreground leading-snug">
					<Link
						className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
						href={issueHref(issue.slug)}
					>
						{issue.subject}
					</Link>
				</h3>
				{issue.preheader && (
					<p className="mt-1 line-clamp-2 text-[14px] text-foreground/60 leading-[1.45]">
						{issue.preheader}
					</p>
				)}
				<IssueBanner
					banner={issue.banner}
					className="mt-3 rounded-xl"
					sizes="(min-width: 768px) 560px, 85vw"
				/>
				<p className="mt-2.5 flex items-center gap-1 font-medium text-[13px] text-foreground/60 transition-colors duration-200 group-hover/row:text-foreground">
					Read the issue
					<ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />
				</p>
			</div>
		</article>
	);
}
