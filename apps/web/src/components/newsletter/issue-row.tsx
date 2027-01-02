import type { IssueSummary } from "@updatenight/types/newsletter";
import { cn } from "@updatenight/ui/lib/utils";
import { Lock } from "lucide-react";
import Link from "next/link";
import { IssueBanner } from "./issue-banner";
import {
	issueDateLabel,
	issueHref,
	issueLockedFor,
	KIND_FILTER_LABELS,
} from "./issue-format";

/** The small label of a daily issue for a reader without a paid plan. */
export function PaidPlanLabel({ className }: { className?: string }) {
	return (
		<span
			className={cn(
				"inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-frame px-2.5 font-medium text-[11.5px] text-foreground/70",
				className
			)}
		>
			<Lock aria-hidden="true" className="size-3" />
			Paid plans
		</span>
	);
}

/**
 * One sent issue in the archive: its day and kind, then the subject as a
 * serif headline and the preheader, and its banner when it has one. The
 * subject is the one link and stretches over the row.
 */
export function IssueRow({
	dailyAvailable,
	issue,
}: {
	dailyAvailable: boolean;
	issue: IssueSummary;
}) {
	const locked = issueLockedFor(issue.kind, dailyAvailable);
	return (
		<li
			className={cn(
				"group/issue relative grid gap-x-8 gap-y-1.5 border-border border-b py-6 first:pt-0 sm:grid-cols-[9.5rem_minmax(0,1fr)]",
				issue.banner && "lg:grid-cols-[9.5rem_minmax(0,1fr)_12rem]"
			)}
		>
			<p className="flex items-center gap-1.5 self-start text-[13px] text-foreground/60 tabular-nums sm:pt-2.5">
				<time dateTime={issue.periodKey}>{issueDateLabel(issue)}</time>
				<span aria-hidden="true">·</span>
				{KIND_FILTER_LABELS[issue.kind]}
			</p>
			<div className="min-w-0">
				<h3 className="font-display font-normal text-[24px] text-foreground leading-[1.1] tracking-[-0.01em] sm:text-[28px]">
					<Link
						className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring group-hover/issue:underline group-hover/issue:decoration-1 group-hover/issue:underline-offset-4"
						href={issueHref(issue.slug)}
					>
						{issue.subject}
					</Link>
				</h3>
				{issue.preheader && (
					<p className="mt-2 line-clamp-2 text-[14.5px] text-foreground/60 leading-relaxed">
						{issue.preheader}
					</p>
				)}
				{locked && <PaidPlanLabel className="mt-3" />}
			</div>
			<IssueBanner
				alt=""
				banner={issue.banner}
				className="mt-3 max-w-md rounded-xl sm:col-start-2 lg:col-start-3 lg:mt-1"
				sizes="(min-width: 1024px) 192px, (min-width: 480px) 448px, 100vw"
			/>
		</li>
	);
}
