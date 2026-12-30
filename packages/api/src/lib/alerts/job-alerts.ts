import { connectedDb } from "../connected-db.ts";
import { alertsOn, availableAlertTypes, jobMailsOn } from "./config.ts";
import { deliverAlert } from "./deliver.ts";
import { mailJob } from "./job-mail.ts";
import {
	type JobNoticeDeps,
	type NewJob,
	noticeNewJobs,
} from "./job-notices.ts";
import { membersWithAlerts } from "./store.ts";

/**
 * The notices about new jobs (job-notices.ts) against the database. They run
 * right after a post and every few minutes from server.ts, so a restart in
 * the middle loses no job.
 */

/** The code of a write that would make a second record with the same id. */
const DUPLICATE_KEY = 11_000;
/** Jobs of one run; the next run takes the rest. */
const JOBS_PER_RUN = 100;

function isDuplicate(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		error.code === DUPLICATE_KEY
	);
}

/** Writes the one record of a job and a member; false when it is there already. */
async function claim(jobId: string, userId: string): Promise<boolean> {
	const { JobNotice } = await connectedDb();
	try {
		await JobNotice.create({ _id: `${jobId}:${userId}`, jobId, userId });
		return true;
	} catch (error) {
		if (isDuplicate(error)) {
			return false;
		}
		throw error;
	}
}

async function newJobs(since: Date, now: Date): Promise<NewJob[]> {
	const { Job } = await connectedDb();
	const { listedFilter } = await import("../jobs-store.ts");
	const fresh = {
		createdAt: { $gte: since },
		noticesSentAt: { $exists: false },
	};
	return await Job.find(await listedFilter(fresh, now))
		.sort({ createdAt: 1 })
		.limit(JOBS_PER_RUN)
		.lean<NewJob[]>();
}

async function finish(jobs: readonly NewJob[], now: Date): Promise<void> {
	const { Job } = await connectedDb();
	await Job.updateMany(
		{ _id: { $in: jobs.map((job) => job._id) } },
		{ $set: { noticesSentAt: now } },
		// The job itself did not change, so its date stays.
		{ timestamps: false }
	);
}

async function openToWork(): Promise<string[]> {
	const { BuilderProfile } = await connectedDb();
	const ids = await BuilderProfile.distinct("userId", { openToWork: true });
	return ids.map(String);
}

function logFailure(error: unknown): void {
	const name = error instanceof Error ? error.name : "error";
	console.error(`[alerts] new job notices failed: ${name}`);
}

const defaultDeps: JobNoticeDeps = {
	candidate: async (userId) =>
		await (await import("../jobs-store.ts")).matchCandidate(userId),
	channelsOn: () => alertsOn() && availableAlertTypes().includes("job"),
	claim,
	deliver: (userId, message) => deliverAlert(userId, message),
	finish,
	logFailure,
	mail: (input) => mailJob(input),
	mailsOn: () => jobMailsOn(),
	newJobs,
	openToWork,
	reachable: membersWithAlerts,
	teams: async (userId) =>
		await (await import("../jobs-store.ts")).teamIdsOf(userId),
};

/**
 * Tells everybody who is open to work about the new jobs that fit them,
 * without making the caller wait and without ever throwing into it.
 */
export function alertNewJobs(): void {
	noticeNewJobs(defaultDeps, new Date()).catch(logFailure);
}
