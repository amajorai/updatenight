import type { PageResult } from "@updatenight/types";
import type { JobMatch, PublicJob } from "@updatenight/types/jobs";
import { Briefcase, SearchX } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import { ErrorState } from "@/src/components/error-state";
import {
	pillClass,
	QUIET_LINK,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import {
	hasJobFilters,
	JOBS_PATH,
	type JobFilters,
	jobPages,
	jobsHref,
} from "@/src/lib/jobs";
import { JobCard } from "./job-card";
import type { JobsViewer } from "./jobs-viewer";

/** How many matches stand above the list; the rest have their own view. */
const MATCHES_ABOVE = 3;

const NOTHING_FITS =
	"No open job fits your profile right now. We match your skills, your stack and your projects.";

/** The address of the view with every match of the viewer. */
export const MATCHES_HREF = `${JOBS_PATH}?view=matches`;

function JobCards({ jobs }: { jobs: readonly PublicJob[] }) {
	return (
		<ul className="mt-4 space-y-3">
			{jobs.map((job) => (
				<li key={job.id}>
					<JobCard job={job} />
				</li>
			))}
		</ul>
	);
}

function MatchCards({ matches }: { matches: readonly JobMatch[] }) {
	return (
		<ul className="mt-4 space-y-3">
			{matches.map((match) => (
				<li key={match.job.id}>
					<JobCard job={match.job} reasons={match.reasons} />
				</li>
			))}
		</ul>
	);
}

/**
 * The jobs that fit the viewer, each with the reasons. Nothing for someone
 * who is not open to work: the card in the right column offers that.
 */
export function MatchesForYou({ viewer }: { viewer: JobsViewer | null }) {
	if (!viewer?.matches.openToWork) {
		return null;
	}
	const { matches } = viewer.matches;
	return (
		<section aria-labelledby="job-matches" className="mt-10">
			<div className="flex items-baseline justify-between gap-3">
				<h2 className={SECTION_TITLE} id="job-matches">
					Matches for you
				</h2>
				{matches.length > MATCHES_ABOVE && (
					<Link className={QUIET_LINK} href={MATCHES_HREF}>
						See all {matches.length}
					</Link>
				)}
			</div>
			{matches.length > 0 ? (
				<MatchCards matches={matches.slice(0, MATCHES_ABOVE)} />
			) : (
				<p className="mt-2 text-[13.5px] text-foreground/60 leading-5">
					{NOTHING_FITS}
				</p>
			)}
		</section>
	);
}

/** Why there are no matches: they are off, or no job fits. */
function noMatches(viewer: JobsViewer): string {
	return viewer.matches.openToWork
		? NOTHING_FITS
		: "Turn on open to work and keep your skills up to date to get matches.";
}

/** What stands in place of the matches when there are none to show. */
function NoMatches({ viewer }: { viewer: JobsViewer | null }) {
	if (!viewer) {
		return (
			<ErrorState
				description="We could not load your matches right now. Try again in a moment."
				title="Your matches did not load"
			/>
		);
	}
	return (
		<EmptyState
			actionHref={JOBS_PATH}
			actionLabel="See all jobs"
			description={noMatches(viewer)}
			icon={Briefcase}
			title="No matches right now"
		/>
	);
}

/** Every match of the viewer, on its own address. */
export function AllMatches({ viewer }: { viewer: JobsViewer | null }) {
	const matches = viewer?.matches.matches ?? [];
	return (
		<section aria-labelledby="job-matches" className="mt-8">
			<div className="flex items-baseline justify-between gap-3">
				<h2 className={SECTION_TITLE} id="job-matches">
					Matches for you
				</h2>
				<Link className={QUIET_LINK} href={JOBS_PATH}>
					All jobs
				</Link>
			</div>
			{matches.length > 0 ? (
				<MatchCards matches={matches} />
			) : (
				<div className="mt-4">
					<NoMatches viewer={viewer} />
				</div>
			)}
		</section>
	);
}

/** What the list says when it holds no jobs, and what to do next. */
function NoJobs({ filters, total }: { filters: JobFilters; total: number }) {
	if (total > 0) {
		return (
			<EmptyState
				actionHref={jobsHref(filters)}
				actionLabel="Go to the first page"
				description="The list is shorter than this page number."
				icon={SearchX}
				title="Nothing on this page"
			/>
		);
	}
	if (hasJobFilters(filters)) {
		return (
			<EmptyState
				actionHref={JOBS_PATH}
				actionLabel="Clear the filters"
				description="Try fewer filters or another word."
				icon={SearchX}
				title="No jobs fit these filters"
			/>
		);
	}
	return (
		<EmptyState
			actionHref="/settings/organizations"
			actionLabel="Post a job with your team"
			description="Teams with a verified domain can post here for free."
			icon={Briefcase}
			title="No open jobs yet"
		/>
	);
}

function JobPager({ filters, pages }: { filters: JobFilters; pages: number }) {
	const { page } = filters;
	return (
		<nav
			aria-label="Pages"
			className="mt-6 flex items-center justify-between gap-3"
		>
			{page > 1 ? (
				<Link
					className={pillClass(false)}
					href={jobsHref(filters, { page: page - 1 })}
				>
					Newer
				</Link>
			) : (
				<span />
			)}
			<span className="text-[13.5px] text-foreground/60 tabular-nums">
				Page {page} of {pages}
			</span>
			{page < pages ? (
				<Link
					className={pillClass(false)}
					href={jobsHref(filters, { page: page + 1 })}
				>
					Older
				</Link>
			) : (
				<span />
			)}
		</nav>
	);
}

/** One page of the open jobs, newest first, with the filters applied. */
export function JobList({
	filters,
	result,
}: {
	filters: JobFilters;
	result: PageResult<PublicJob>;
}) {
	const pages = jobPages(result.total, result.limit);
	return (
		<section aria-labelledby="job-list" className="mt-10">
			<div className="flex items-baseline justify-between gap-3">
				<h2 className={SECTION_TITLE} id="job-list">
					{hasJobFilters(filters) ? "Jobs that fit your filters" : "Open jobs"}
				</h2>
				<span className="text-[13px] text-foreground/60 tabular-nums">
					{result.total} {result.total === 1 ? "job" : "jobs"}
				</span>
			</div>
			{result.items.length > 0 ? (
				<>
					<JobCards jobs={result.items} />
					{pages > 1 && <JobPager filters={filters} pages={pages} />}
				</>
			) : (
				<div className="mt-4">
					<NoJobs filters={filters} total={result.total} />
				</div>
			)}
		</section>
	);
}
