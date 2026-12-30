import {
	JOB_TYPE_LABELS,
	type JobMatchReason,
	type PublicJob,
} from "@updatenight/types/jobs";
import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import { BadgeCheck, Check } from "lucide-react";
import Link from "next/link";
import { PANEL_HOVER, TAG } from "@/src/components/gallery/gallery-classes";
import { jobPath, jobPlace, jobsHref, parseJobFilters } from "@/src/lib/jobs";

const SHOWN_TOOLS = 6;
const NO_FILTERS = parseJobFilters({});

/** Why a job fits the viewer, one short line each. */
export function MatchReasons({
	reasons,
}: {
	reasons: readonly JobMatchReason[];
}) {
	return (
		<ul className="space-y-1">
			{reasons.map((reason) => (
				<li
					className="flex items-start gap-2 text-[13.5px] text-foreground/70 leading-5"
					key={`${reason.kind}:${reason.text}`}
				>
					<Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
					<span className="min-w-0 break-words">{reason.text}</span>
				</li>
			))}
		</ul>
	);
}

/** The team behind a job, with the domain it proved it runs. */
export function JobCompany({ company }: { company: PublicJob["company"] }) {
	return (
		<span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13.5px] text-foreground/60">
			<span className="min-w-0 truncate">{company.name}</span>
			<BadgeCheck aria-hidden="true" className="size-3.5 shrink-0" />
			<span className="sr-only">Verified domain:</span>
			<span className="min-w-0 truncate text-foreground/45">
				{company.domain}
			</span>
		</span>
	);
}

/** The tools of a job. Each opens the jobs that ask for the same tool. */
export function JobTools({
	className,
	max,
	stack,
}: {
	className?: string;
	max?: number;
	stack: readonly string[];
}) {
	if (stack.length === 0) {
		return null;
	}
	const shown = max ? stack.slice(0, max) : stack;
	const more = stack.length - shown.length;
	return (
		<ul className="flex flex-wrap gap-1.5">
			{shown.map((tool) => (
				<li key={tool}>
					<Link
						className={cn(
							TAG,
							"relative outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
							className
						)}
						href={jobsHref(NO_FILTERS, { stack: tool })}
					>
						{tool}
					</Link>
				</li>
			))}
			{more > 0 && (
				<li className="flex h-7 items-center px-1 text-[12.5px] text-foreground/45">
					{`+${more}`}
				</li>
			)}
		</ul>
	);
}

/** One job of the list: who, what, where, the tools, and why it fits. */
export function JobCard({
	job,
	reasons = [],
}: {
	job: PublicJob;
	reasons?: readonly JobMatchReason[];
}) {
	const facts = [jobPlace(job), JOB_TYPE_LABELS[job.type], job.salary].filter(
		Boolean
	);
	return (
		<article
			className={`${PANEL_HOVER} relative flex gap-4 p-4 sm:p-5`}
			data-testid="job-card"
		>
			<EntryLogoTile
				className="size-11 shrink-0 rounded-[12px] font-display text-xl"
				logo={job.company.logo}
				name={job.company.name}
			/>
			<div className="min-w-0 flex-1 space-y-3">
				<div>
					<div className="flex items-start justify-between gap-3">
						<h3 className="min-w-0 break-words font-medium text-[16px] text-foreground leading-6">
							<Link
								className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
								href={jobPath(job.slug)}
							>
								{job.title}
							</Link>
						</h3>
						<span className="hidden shrink-0 text-[12.5px] text-foreground/45 leading-6 sm:block">
							<LocalTime format="date" value={job.createdAt} />
						</span>
					</div>
					<JobCompany company={job.company} />
					<p className="mt-1.5 break-words text-[13.5px] text-foreground/60">
						{facts.join(" · ")}
					</p>
				</div>
				<JobTools
					className="bg-background"
					max={SHOWN_TOOLS}
					stack={job.stack}
				/>
				{reasons.length > 0 && <MatchReasons reasons={reasons} />}
			</div>
		</article>
	);
}
