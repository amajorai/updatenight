"use client";

import { JOB_LISTED_DAYS, MAX_OPEN_JOBS } from "@updatenight/types/jobs";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
	PANEL,
	PANEL_ACTION_SOLID,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";
import { draftOf, EMPTY_JOB_DRAFT, type JobDraft } from "@/src/lib/job-draft";
import { type PostingTeam, teamSettingsPath } from "@/src/lib/jobs";
import { JobFormDialog } from "./job-form-dialog";
import {
	changeJob,
	deleteJob,
	JobError,
	listPostingTeams,
	listTeamJobs,
	type TeamJob,
} from "./jobs-api";
import { TeamJobRow } from "./team-job-row";

/** The job in the form: one of the team's, or a new one. */
type Editing = { job: TeamJob | null } | null;

const draftKey = (job: TeamJob | null) => job?.id ?? "new";

function JobsSkeleton() {
	return (
		<div className="rounded-2xl bg-frame p-4 sm:p-5">
			<ContentSkeleton label="Loading your team's jobs">
				<div className="flex items-start justify-between gap-3">
					<div>
						<p className="font-medium text-[16px]">The title of a job</p>
						<p className="mt-1 text-[13.5px]">Remote · Full time</p>
						<p className="mt-0.5 text-[13.5px]">Listed until a day</p>
					</div>
					<div className="h-7 w-16 rounded-full bg-background" />
				</div>
				<div className="mt-3 flex gap-2">
					<div className="h-9 w-16 rounded-full bg-background" />
					<div className="h-9 w-20 rounded-full bg-background" />
					<div className="h-9 w-20 rounded-full bg-background" />
				</div>
			</ContentSkeleton>
		</div>
	);
}

/** Why the team cannot post yet, and the way to fix it. */
function VerifyFirst({
	hasOpenJobs,
	orgSlug,
}: {
	hasOpenJobs: boolean;
	orgSlug: string;
}) {
	return (
		<div className="mt-4" data-testid="jobs-verify-domain">
			<p className="text-[14px] text-foreground/70 leading-relaxed">
				Verify a domain before you post a job, so people know it is really your
				team.
				{hasOpenJobs && " Until then your open jobs are not on the job board."}
			</p>
			<Link
				className={`${PANEL_ACTION_SOLID} mt-3`}
				href={teamSettingsPath(orgSlug, "domains")}
			>
				Verify a domain
			</Link>
		</div>
	);
}

/**
 * The Jobs tab of a team's settings: every member sees the team's jobs,
 * owners and admins post, edit, close, reopen and delete them.
 */
export function TeamJobsTab({
	currentRole,
	orgId,
	orgSlug,
}: {
	currentRole: string;
	orgId: string;
	orgSlug: string;
}) {
	const canManage = currentRole === "owner" || currentRole === "admin";
	const [jobs, setJobs] = useState<TeamJob[] | null>(null);
	const [loadError, setLoadError] = useState(false);
	// Null while unknown: the API then says it when the team posts.
	const [verified, setVerified] = useState<boolean | null>(null);
	const [editing, setEditing] = useState<Editing>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const drafts = useRef(new Map<string, JobDraft>());
	const { confirm, dialog } = useConfirm();

	const load = useCallback(() => {
		setLoadError(false);
		Promise.all([
			listTeamJobs(orgId),
			listPostingTeams().catch((): PostingTeam[] => []),
		])
			.then(([list, teams]) => {
				setVerified(teams.find((team) => team.id === orgId)?.verified ?? null);
				setJobs(list);
			})
			.catch(() => setLoadError(true));
	}, [orgId]);

	useEffect(load, [load]);

	const openCount = (jobs ?? []).filter((job) => job.status === "open").length;
	const full = openCount >= MAX_OPEN_JOBS;
	const unverified = verified === false;

	function put(next: TeamJob) {
		setJobs((list) => {
			const rows = list ?? [];
			return rows.some((row) => row.id === next.id)
				? rows.map((row) => (row.id === next.id ? next : row))
				: [next, ...rows];
		});
	}

	function handleSaved(next: TeamJob) {
		const isNew = !editing?.job;
		drafts.current.delete(draftKey(editing?.job ?? null));
		put(next);
		setEditing(null);
		toast.success(isNew ? "Job posted" : "Job saved");
	}

	function handleNeedsDomain() {
		setEditing(null);
		setVerified(false);
		toast.error("Verify a domain for this team first.");
	}

	async function run(job: TeamJob, work: () => Promise<void>) {
		setBusy(job.id);
		try {
			await work();
		} catch (error) {
			if (error instanceof JobError && error.needsDomain) {
				handleNeedsDomain();
			} else {
				toast.error((error as Error).message);
			}
		} finally {
			setBusy(null);
		}
	}

	const setStatus = (job: TeamJob, status: TeamJob["status"]) =>
		run(job, async () => {
			put(await changeJob(orgId, job.id, { status }));
			toast.success(status === "open" ? "Job is open again" : "Job closed");
		});

	async function handleDelete(job: TeamJob) {
		const ok = await confirm({
			title: `Delete ${job.title}?`,
			description:
				"Its page goes away for good and old links stop working. Close it instead to keep the page.",
			actionLabel: "Delete job",
			destructive: true,
		});
		if (!ok) {
			return;
		}
		await run(job, async () => {
			await deleteJob(orgId, job.id);
			drafts.current.delete(job.id);
			setJobs((list) => (list ?? []).filter((row) => row.id !== job.id));
		});
	}

	const inForm = editing?.job ?? null;

	return (
		<section className="space-y-4 pt-4" data-testid="jobs-tab">
			<div className={PANEL}>
				<h2 className={SECTION_TITLE}>Jobs</h2>
				<p className="mt-1 text-[14px] text-foreground/60 leading-relaxed">
					Post your open roles on the job board. People who are open to work see
					the ones that fit them. A job is listed for {JOB_LISTED_DAYS} days,
					then you can list it again.
				</p>
				{!canManage && (
					<p className="mt-3 text-[13.5px] text-foreground/45">
						Owners and admins can post and change jobs.
					</p>
				)}
				{canManage && jobs && unverified && (
					<VerifyFirst hasOpenJobs={openCount > 0} orgSlug={orgSlug} />
				)}
				{canManage && jobs && !unverified && (
					<div className="mt-4 flex flex-wrap items-center gap-3">
						<button
							className={PANEL_ACTION_SOLID}
							disabled={full}
							onClick={() => setEditing({ job: null })}
							type="button"
						>
							Post a job
						</button>
						{full && (
							<p
								className="min-w-0 flex-1 text-[13.5px] text-foreground/70"
								data-testid="jobs-limit"
							>
								Your team has {MAX_OPEN_JOBS} open jobs, the most a team can
								have. Close one to post another.
							</p>
						)}
					</div>
				)}
			</div>

			{jobs === null && !loadError && <JobsSkeleton />}
			{loadError && (
				<div className={PANEL}>
					<p className="text-[14px] text-foreground/70">
						Your team's jobs could not load.
					</p>
					<button
						className={`${PANEL_ACTION_SOLID} mt-3`}
						onClick={load}
						type="button"
					>
						Try again
					</button>
				</div>
			)}
			{jobs && jobs.length === 0 && (
				<p className="px-1 text-[14px] text-foreground/50">
					Your team has not posted a job yet.
				</p>
			)}
			{jobs && jobs.length > 0 && (
				<ul className="space-y-3">
					{jobs.map((job) => (
						<TeamJobRow
							busy={busy === job.id}
							canManage={canManage}
							canReopen={!(full || unverified)}
							job={job}
							key={job.id}
							onDelete={() => handleDelete(job)}
							onEdit={() => setEditing({ job })}
							onStatus={(status) => setStatus(job, status)}
						/>
					))}
				</ul>
			)}
			{canManage && (
				<JobFormDialog
					initial={
						drafts.current.get(draftKey(inForm)) ??
						(inForm ? draftOf(inForm) : EMPTY_JOB_DRAFT)
					}
					job={inForm}
					onCancel={() => setEditing(null)}
					onDraft={(draft) => drafts.current.set(draftKey(inForm), draft)}
					onNeedsDomain={handleNeedsDomain}
					onSaved={handleSaved}
					open={editing !== null}
					orgId={orgId}
				/>
			)}
			{dialog}
		</section>
	);
}
