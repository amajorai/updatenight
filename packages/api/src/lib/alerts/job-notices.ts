import { type MatchCandidate, matchJob } from "../job-match.ts";
import type { JobRow } from "../jobs.ts";
import type { JobMail } from "./job-mail.ts";
import { type AlertMessage, buildAlert, type SendOutcome } from "./messages.ts";

/**
 * Tells members who are open to work about new jobs that fit them. Safe to
 * run twice and on two servers at once: a job and a member are claimed
 * together before anything is sent, and a claim is given out once. A claim
 * whose notice reached the member in no way is given back for a later run.
 * A run that stops halfway leaves its jobs unfinished, so the next run goes
 * on with the members who were not told yet; only a notice that was being
 * sent at that moment is not sent again, as nobody knows whether it arrived.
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
	deliver: (userId: string, message: AlertMessage) => Promise<SendOutcome>;
	/** Marks jobs as told, so no later run takes them. */
	finish: (jobs: readonly NewJob[], now: Date) => Promise<void>;
	/** Lets a later run send a failed notice; false after the last try. */
	giveBack: (jobId: string, userId: string) => Promise<boolean>;
	logFailure: (error: unknown) => void;
	mail: (input: JobMail) => Promise<SendOutcome>;
	/** True when the server mails job alerts too. */
	mailsOn: () => boolean;
	/** The jobs that list now, were posted since, and are not finished. */
	newJobs: (since: Date, now: Date) => Promise<NewJob[]>;
	openToWork: () => Promise<string[]>;
	/** The members with a linked chat or a browser that gets alerts. */
	reachable: () => Promise<string[]>;
	/** Whether the server stops: nobody else is told then. */
	stopping?: () => boolean;
	/** The ids of the member's own teams, whose jobs are not news to them. */
	teams: (userId: string) => Promise<string[]>;
}

/** A job older than this is no news; it still shows under "Matches for you". */
export const NEW_JOB_MS = 24 * 60 * 60 * 1000;
const PEOPLE_BATCH = 20;

interface WaysOn {
	channels: boolean;
	mails: boolean;
}

/** Sends one claimed notice; true when it failed and another try is left. */
async function sendNotice(
	mail: JobMail,
	on: WaysOn,
	deps: JobNoticeDeps
): Promise<boolean> {
	const { jobId, ownerId, ...about } = mail;
	const outcomes = await Promise.all([
		on.channels
			? deps.deliver(ownerId, buildAlert({ ...about, type: "job" }))
			: "skipped",
		on.mails ? deps.mail(mail) : "skipped",
	]);
	// One way that got through is enough: nobody is told twice.
	if (outcomes.includes("sent") || !outcomes.includes("failed")) {
		return false;
	}
	return await deps.giveBack(jobId, ownerId);
}

/** Answers true when a notice has to go out in a later run. */
async function tellPerson(
	userId: string,
	jobs: readonly NewJob[],
	on: WaysOn,
	deps: JobNoticeDeps
): Promise<boolean> {
	const who = await deps.candidate(userId);
	if (!who) {
		return false;
	}
	const teams = await deps.teams(userId);
	let again = false;
	for (const job of jobs) {
		const match = matchJob(job, who);
		const own = job.createdBy === userId || teams.includes(job.orgId);
		if (match.score === 0 || own) {
			continue;
		}
		if (deps.stopping?.()) {
			return true;
		}
		const jobId = String(job._id);
		if (!(await deps.claim(jobId, userId))) {
			continue;
		}
		const mail = {
			companyName: job.companyName,
			jobId,
			ownerId: userId,
			reasons: match.reasons.map((reason) => reason.text),
			slug: job.slug,
			title: job.title,
		};
		again = (await sendNotice(mail, on, deps)) || again;
	}
	return again;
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
		if (deps.stopping?.()) {
			// The jobs stay unfinished: the next server tells the others.
			return;
		}
		const results = await Promise.allSettled(
			people
				.slice(start, start + PEOPLE_BATCH)
				.map((userId) => tellPerson(userId, jobs, on, deps))
		);
		for (const result of results) {
			if (result.status === "rejected") {
				missed = true;
				deps.logFailure(result.reason);
			} else if (result.value) {
				missed = true;
			}
		}
	}
	// With a member missed the jobs stay unfinished and the next run tries again.
	if (!missed) {
		await deps.finish(jobs, now);
	}
}
