/**
 * Whether an import job still runs. A process that ends leaves its job
 * open, so an open status alone says nothing. A running job writes a sign
 * of life (`aliveAt`) about every minute, and one that stayed silent for a
 * few minutes counts as stopped. A job without the field keeps the older
 * rule: stopped when it is still open three hours after it was created.
 */
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";

const HOUR_MS = 60 * 60 * 1000;
/** How often a running job says that it is alive. */
export const SIGN_OF_LIFE_MS = 60 * 1000;
/** A job silent for this long stopped with its process. */
export const SILENT_JOB_MS = 5 * 60 * 1000;
/** The same for a job that never wrote a sign of life. */
export const OLD_JOB_MS = 3 * HOUR_MS;
/**
 * The wait between the start of a run that broke off and the next try. Long
 * enough that a run that always fails does not start on every look.
 */
export const RETRY_RUN_MS = HOUR_MS;

const OPEN_STATUSES: readonly string[] = ["queued", "running"];
/** A job that ends between two looks is worth another try, not an error. */
const CLAIM_TRIES = 5;

// biome-ignore lint/suspicious/noExplicitAny: mongoose model
type JobModel = any;

export interface JobLife {
	aliveAt?: Date | null;
	createdAt?: Date | null;
	status?: string | null;
}

/** Whether `job` is open and its process still works on it. */
export function isJobAlive(
	job: JobLife | null | undefined,
	now: Date
): boolean {
	if (!(job && OPEN_STATUSES.includes(job.status ?? ""))) {
		return false;
	}
	if (job.aliveAt) {
		return job.aliveAt.getTime() >= now.getTime() - SILENT_JOB_MS;
	}
	return (job.createdAt?.getTime() ?? 0) >= now.getTime() - OLD_JOB_MS;
}

/** The fields of a run that `nextRunAt` reads. */
export const RUN_CLOCK_FIELDS = {
	aliveAt: 1,
	createdAt: 1,
	retryAt: 1,
	status: 1,
} as const;

/**
 * When the run after `last` is due: `intervalHours` after its start. A run
 * that failed or stopped with its process is tried again sooner, but not
 * before the time an AI limit gave it (`retryAt`).
 */
export function nextRunAt(
	last: (JobLife & { retryAt?: Date | null }) | null | undefined,
	intervalHours: number,
	now: Date
): Date {
	const startedAt = last?.createdAt?.getTime() ?? 0;
	const regular = startedAt + intervalHours * HOUR_MS;
	const brokeOff =
		last?.status === "failed" ||
		(OPEN_STATUSES.includes(last?.status ?? "") && !isJobAlive(last, now));
	if (!brokeOff) {
		return new Date(regular);
	}
	const again = Math.max(
		startedAt + RETRY_RUN_MS,
		last?.retryAt?.getTime() ?? 0
	);
	return new Date(Math.min(regular, again));
}

/** Marks the open jobs of `filter` that stopped with their process as failed. */
async function closeStoppedJobs(
	ScrapeJob: JobModel,
	filter: Record<string, unknown>,
	now: Date
): Promise<void> {
	await ScrapeJob.updateMany(
		{
			...filter,
			status: { $in: OPEN_STATUSES },
			$or: [
				{ aliveAt: { $lt: new Date(now.getTime() - SILENT_JOB_MS) } },
				{
					aliveAt: null,
					createdAt: { $lt: new Date(now.getTime() - OLD_JOB_MS) },
				},
			],
		},
		{
			$set: { status: "failed", completedAt: now },
			$push: { errors: "Stopped without finishing (the process ended)" },
		}
	);
}

export type ClaimedJob =
	| { job: JobModel; jobId: string; started: true }
	/** Another job of the same claim runs: `jobId` is that one. */
	| { jobId: string; started: false };

/**
 * Creates a job, or answers the running one of the same `claim`. The unique
 * index on `claim` decides between two starts in the same instant. A job
 * gives its claim up when the next start finds it finished or stopped.
 * `same` finds the jobs of this kind, for kinds that ran before there were
 * claims; by default the jobs that hold the claim.
 */
export async function claimJob(
	ScrapeJob: JobModel,
	claim: string,
	fields: Record<string, unknown>,
	options: { now?: () => Date; same?: Record<string, unknown> } = {}
): Promise<ClaimedJob> {
	const same = options.same ?? { claim };
	for (let attempt = 0; attempt < CLAIM_TRIES; attempt++) {
		const now = options.now?.() ?? new Date();
		await closeStoppedJobs(ScrapeJob, same, now);
		await ScrapeJob.updateMany(
			{ claim, status: { $nin: OPEN_STATUSES } },
			{ $unset: { claim: "" } }
		);
		const running = await ScrapeJob.findOne({
			...same,
			status: { $in: OPEN_STATUSES },
		})
			.select({ _id: 1 })
			.lean();
		if (running) {
			return { jobId: String(running._id), started: false };
		}
		try {
			const job = await ScrapeJob.create({ ...fields, aliveAt: now, claim });
			return { job, jobId: String(job._id), started: true };
		} catch (error) {
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
		}
	}
	throw new Error("The import could not be started. Try again.");
}

/** The claim of an import of `kind`: its buttons work on the same rows. */
export function importClaim(kind: string): string {
	return `import:${kind}`;
}

/** Creates the queued job of an import button, or answers the running one. */
export function claimImportJob(
	ScrapeJob: JobModel,
	kind: string,
	inputSize: number
): Promise<ClaimedJob> {
	return claimJob(ScrapeJob, importClaim(kind), {
		status: "queued",
		sourceKind: kind,
		inputSize,
		extractedCount: 0,
		errors: [],
	});
}

/**
 * Runs `work` and writes the job's sign of life about every minute while it
 * lasts. The timer never keeps the process alive and always ends with the
 * work. A write that fails is left to the next one.
 */
export async function withSignOfLife<T>(
	ScrapeJob: JobModel,
	jobId: string,
	work: () => Promise<T>,
	everyMs = SIGN_OF_LIFE_MS
): Promise<T> {
	const signal = async () => {
		try {
			await ScrapeJob.updateOne(
				{ _id: jobId, status: { $in: OPEN_STATUSES } },
				{ $set: { aliveAt: new Date() } }
			);
		} catch {
			// the next sign follows
		}
	};
	const timer = setInterval(signal, everyMs);
	timer.unref?.();
	try {
		return await work();
	} finally {
		clearInterval(timer);
	}
}
