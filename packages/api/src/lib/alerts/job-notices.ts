import { type MatchCandidate, matchJob } from "../job-match.ts";
import type { JobRow } from "../jobs.ts";
import type { JobMail } from "./job-mail.ts";
import { type AlertMessage, buildAlert } from "./messages.ts";

/**
 * Tells members who are open to work about new jobs that fit them. Safe to
 * run twice and on two servers at once: a job and a member are claimed
 * together before anything is sent, and a claim is given out once. A run
 * that stops halfway leaves its jobs unfinished, so the next run goes on
 * with the members who were not told yet.
 */

/** A job as the notices read it. */
export type NewJob = JobRow & { createdBy?: string | null };

export interface JobNoticeDeps {
	/** What a match reads; null when the member is not open to work any more. */
	candidate: (userId: string) => Promise<MatchCandidate | null>;
	/** True when Telegram or push sends job alerts. */
	channelsOn: () => boolean;
	/** True for the one caller that may tell this member about this job. */
	claim: (jobId: string, userId: string) => Promise<boolean>;
	deliver: (userId: string, message: AlertMessage) => Promise<unknown>;
	/** Marks jobs as told, so no later run takes them. */
	finish: (jobs: readonly NewJob[], now: Date) => Promise<void>;
	logFailure: (error: unknown) => void;
	mail: (input: JobMail) => Promise<unknown>;
	/** True when the server mails job alerts too. */
	mailsOn: () => boolean;
	/** The jobs that list now, were posted since, and are not finished. */
	newJobs: (since: Date, now: Date) => Promise<NewJob[]>;
	openToWork: () => Promise<string[]>;
	/** The members with a linked chat or a browser that gets alerts. */
	reachable: () => Promise<string[]>;
	/** The ids of the member's own teams, whose jobs are not news to them. */
	teams: (userId: string) => Promise<string[]>;
}

/** A job older than this is no news; it still shows under "Matches for you". */
export const NEW_JOB_MS = 24 * 60 * 60 * 1000;
const PEOPLE_BATCH = 20;

async function tellPerson(
	userId: string,
	jobs: readonly NewJob[],
	on: { channels: boolean; mails: boolean },
	deps: JobNoticeDeps
): Promise<void> {
	const who = await deps.candidate(userId);
	if (!who) {
		return;
	}
	const teams = await deps.teams(userId);
	for (const job of jobs) {
		const match = matchJob(job, who);
		const own = job.createdBy === userId || teams.includes(job.orgId);
		if (match.score === 0 || own) {
			continue;
		}
		const jobId = String(job._id);
		if (!(await deps.claim(jobId, userId))) {
			continue;
		}
		const about = {
			companyName: job.companyName,
			reasons: match.reasons.map((reason) => reason.text),
			slug: job.slug,
			title: job.title,
		};
		await Promise.all([
			on.channels
				? deps.deliver(userId, buildAlert({ ...about, type: "job" }))
				: null,
			on.mails ? deps.mail({ ...about, jobId, ownerId: userId }) : null,
		]);
	}
}

/** The members to look at: with no mails, only those an alert can reach. */
async function peopleToTell(
	mails: boolean,
	deps: JobNoticeDeps
): Promise<string[]> {
	if (mails) {
		return await deps.openToWork();
	}
	const [people, reachable] = await Promise.all([
		deps.openToWork(),
		deps.reachable(),
	]);
	const canReach = new Set(reachable);
	return people.filter((id) => canReach.has(id));
}

export async function noticeNewJobs(
	deps: JobNoticeDeps,
	now: Date
): Promise<void> {
	const on = { channels: deps.channelsOn(), mails: deps.mailsOn() };
	if (!(on.channels || on.mails)) {
		return;
	}
	const jobs = await deps.newJobs(new Date(now.getTime() - NEW_JOB_MS), now);
	if (jobs.length === 0) {
		return;
	}
	const people = await peopleToTell(on.mails, deps);
	let missed = false;
	for (let start = 0; start < people.length; start += PEOPLE_BATCH) {
		const results = await Promise.allSettled(
			people
				.slice(start, start + PEOPLE_BATCH)
				.map((userId) => tellPerson(userId, jobs, on, deps))
		);
		for (const result of results) {
			if (result.status === "rejected") {
				missed = true;
				deps.logFailure(result.reason);
			}
		}
	}
	// With a member missed the jobs stay unfinished and the next run tries again.
	if (!missed) {
		await deps.finish(jobs, now);
	}
}
