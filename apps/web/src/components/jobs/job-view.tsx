import { JOB_ROLE_LABELS, JOB_TYPE_LABELS } from "@updatenight/types/jobs";
import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { ArrowUpRight, Mail, Pencil } from "lucide-react";
import Link from "next/link";
import {
	PANEL,
	PRIMARY_ACTION,
	RULED,
	SECONDARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import {
	applyHref,
	JOBS_PATH,
	type JobPageData,
	jobPlace,
	jobsHref,
	parseJobFilters,
} from "@/src/lib/jobs";
import { JobCompany, JobTools, MatchReasons } from "./job-card";

type Job = JobPageData["job"];

const NO_FILTERS = parseJobFilters({});

/** The apply button: the team's own page in a new tab, or a mail. */
function ApplyAction({ job }: { job: Job }) {
	const href = applyHref(job);
	if (!(job.open && href)) {
		return null;
	}
	const byMail = href.startsWith("mailto:");
	return (
		<a
			className={PRIMARY_ACTION}
			href={href}
			rel="noopener noreferrer"
			target={byMail ? undefined : "_blank"}
		>
			{byMail ? "Apply by email" : "Apply"}
			{byMail ? (
				<Mail aria-hidden="true" className="size-4" />
			) : (
				<ArrowUpRight aria-hidden="true" className="size-4" />
			)}
		</a>
	);
}

/** Why a closed job is still here and where to look instead. */
function ClosedNote({ job }: { job: Job }) {
	const ranOut = new Date(job.expiresAt).getTime() <= Date.now();
	return (
		<section className={`${PANEL} mt-6`} data-testid="job-closed">
			<h2 className={SECTION_TITLE}>This job is closed</h2>
			<p className="mt-1 text-[14px] text-foreground/60 leading-relaxed">
				{ranOut ? (
					<>
						It was listed until{" "}
						<LocalTime format="date" value={job.expiresAt} />.{" "}
					</>
				) : (
					`${job.company.name} is not taking applications here now. `
				)}
				The text stays up so old links still work.
			</p>
			<Link
				className={`${PRIMARY_ACTION} mt-4`}
				href={jobsHref(NO_FILTERS, { role: job.role })}
			>
				See open {JOB_ROLE_LABELS[job.role]} jobs
			</Link>
		</section>
	);
}

function Facts({ job }: { job: Job }) {
	const facts = [
		{ label: "Where", value: jobPlace(job) },
		{ label: "Type", value: JOB_TYPE_LABELS[job.type] },
		{ label: "Role", value: JOB_ROLE_LABELS[job.role] },
		...(job.salary ? [{ label: "Pay", value: job.salary }] : []),
	];
	return (
		<dl className={`${RULED} divide-y divide-border text-[14px]`}>
			{facts.map((fact) => (
				<div className="flex justify-between gap-4 px-4 py-3" key={fact.label}>
					<dt className="shrink-0 text-foreground/60">{fact.label}</dt>
					<dd className="min-w-0 break-words text-right">{fact.value}</dd>
				</div>
			))}
			<div className="flex justify-between gap-4 px-4 py-3">
				<dt className="shrink-0 text-foreground/60">Posted</dt>
				<dd className="text-right">
					<LocalTime format="date" value={job.createdAt} />
				</dd>
			</div>
			{job.open && (
				<div className="flex justify-between gap-4 px-4 py-3">
					<dt className="shrink-0 text-foreground/60">Listed until</dt>
					<dd className="text-right">
						<LocalTime format="date" value={job.expiresAt} />
					</dd>
				</div>
			)}
		</dl>
	);
}

/** The team, linked to its publisher page when it runs one. */
function Company({ company }: { company: Job["company"] }) {
	const words = <JobCompany company={company} />;
	return (
		<div className="mt-6 flex items-center gap-3">
			<EntryLogoTile
				className="size-12 shrink-0 rounded-[12px] font-display text-xl"
				logo={company.logo}
				name={company.name}
			/>
			{company.slug ? (
				<Link
					className="min-w-0 rounded-sm outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring"
					href={`/publishers/${encodeURIComponent(company.slug)}`}
				>
					{words}
				</Link>
			) : (
				words
			)}
		</div>
	);
}

/** One job: who hires, the facts, how to apply, and why it fits you. */
export function JobView({
	data,
	editHref,
}: {
	data: JobPageData;
	/** The jobs of the team's settings, for someone who may edit this job. */
	editHref: string | null;
}) {
	const { job, match } = data;
	return (
		<article>
			<nav aria-label="Breadcrumb" className="text-[13px] text-foreground/60">
				<Link className="hover:text-foreground" href={JOBS_PATH}>
					Jobs
				</Link>
				<span aria-hidden="true" className="mx-2 text-foreground/25">
					/
				</span>
				<Link
					className="hover:text-foreground"
					href={jobsHref(NO_FILTERS, { role: job.role })}
				>
					{JOB_ROLE_LABELS[job.role]}
				</Link>
			</nav>
			<header>
				<Company company={job.company} />
				<h1 className="mt-4 break-words font-display font-normal text-[40px] text-foreground leading-none tracking-[-0.01em] sm:text-[52px]">
					{job.title}
				</h1>
				<div className="mt-6 flex flex-wrap items-center gap-2 empty:hidden">
					<ApplyAction job={job} />
					{editHref && (
						<Link className={SECONDARY_ACTION} href={editHref}>
							<Pencil aria-hidden="true" className="size-4" />
							Edit in your team's jobs
						</Link>
					)}
				</div>
			</header>
			{!job.open && <ClosedNote job={job} />}
			{job.open && match && match.reasons.length > 0 && (
				<section className={`${PANEL} mt-6`} data-testid="job-match">
					<h2 className={`${SECTION_TITLE} mb-2`}>Your match</h2>
					<MatchReasons reasons={match.reasons} />
				</section>
			)}
			<div className="mt-10 grid gap-10 md:grid-cols-[minmax(0,1fr)_260px]">
				<section>
					<h2 className={`${SECTION_TITLE} mb-2.5`}>About the job</h2>
					<p className="whitespace-pre-wrap break-words text-[15.5px] text-foreground/70 leading-[1.7]">
						{job.description}
					</p>
				</section>
				<aside aria-label="Facts" className="space-y-5">
					<Facts job={job} />
					<JobTools stack={job.stack} />
				</aside>
			</div>
		</article>
	);
}
