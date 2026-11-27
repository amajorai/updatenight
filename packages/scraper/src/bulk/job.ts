import type { PipelineCounts } from "@updatenight/types";
import type { PipelineDeps } from "./deps.ts";
import { MAX_ATTEMPTS } from "./deps.ts";

export const BULK_KINDS = ["discord", "telegram"] as const;

/** RawSource filter for rows the bulk pipeline owns. */
export const BULK_FILTER = {
	kind: { $in: [...BULK_KINDS] },
	mergedInto: { $exists: false },
};

export const WAITING_TRIAGE = {
	...BULK_FILTER,
	triage: { $exists: false },
	failed: { $ne: true },
};

export function waitingFor(type: "catalog" | "news") {
	return {
		...BULK_FILTER,
		"triage.type": type,
		processed: false,
		failed: { $ne: true },
	};
}

/** Pipeline counts for the console and the admin Scrape page. */
export async function pipelineCounts(
	models: PipelineDeps["models"]
): Promise<PipelineCounts> {
	const { RawSource } = models;
	const [
		ingested,
		triaged,
		catalog,
		news,
		skipped,
		extracted,
		newsWritten,
		failed,
		waitingTriage,
		waitingExtract,
		waitingNews,
	] = await Promise.all([
		RawSource.countDocuments(BULK_FILTER),
		RawSource.countDocuments({ ...BULK_FILTER, triage: { $exists: true } }),
		RawSource.countDocuments({ ...BULK_FILTER, "triage.type": "catalog" }),
		RawSource.countDocuments({ ...BULK_FILTER, "triage.type": "news" }),
		RawSource.countDocuments({ ...BULK_FILTER, "triage.type": "skip" }),
		RawSource.countDocuments({ ...BULK_FILTER, entryId: { $exists: true } }),
		RawSource.countDocuments({ ...BULK_FILTER, newsId: { $exists: true } }),
		RawSource.countDocuments({ ...BULK_FILTER, failed: true }),
		RawSource.countDocuments(WAITING_TRIAGE),
		RawSource.countDocuments(waitingFor("catalog")),
		RawSource.countDocuments(waitingFor("news")),
	]);
	return {
		ingested,
		triaged,
		catalog,
		news,
		skipped,
		extracted,
		newsWritten,
		failed,
		waitingTriage,
		waitingExtract,
		waitingNews,
	};
}

export interface StageStats {
	[key: string]: number;
}

/** A ScrapeJob document that records one stage run. */
export interface StageJob {
	fail: (error: unknown, retryAt?: Date) => Promise<void>;
	finish: () => Promise<void>;
	id: string;
	progress: (stats: StageStats) => Promise<void>;
}

const SAVE_EVERY_MS = 5000;

export async function startStageJob(
	deps: PipelineDeps,
	stage: string,
	sourceKind: string,
	inputSize: number,
	existingJobId?: string
): Promise<StageJob> {
	const { ScrapeJob } = deps.models;
	const job = existingJobId
		? await ScrapeJob.findById(existingJobId)
		: await ScrapeJob.create({
				status: "running",
				sourceKind,
				stage,
				inputSize,
				extractedCount: 0,
				errors: [],
			});
	if (!job) {
		throw new Error(`Scrape job ${existingJobId} not found`);
	}
	job.status = "running";
	job.stage = stage;
	await job.save();
	let lastSave = 0;
	let latest: StageStats = {};

	const save = async (force: boolean) => {
		const now = Date.now();
		if (!force && now - lastSave < SAVE_EVERY_MS) {
			return;
		}
		lastSave = now;
		job.stats = { ...(job.stats ?? {}), [stage]: latest };
		job.extractedCount =
			(latest.written ?? 0) +
			(latest.linked ?? 0) +
			(latest.triaged ?? 0) +
			(latest.upserted ?? 0);
		job.markModified?.("stats");
		await job.save();
	};

	return {
		id: String(job._id),
		progress: async (stats) => {
			latest = stats;
			await save(false);
		},
		finish: async () => {
			await save(true);
			if (!existingJobId) {
				job.status = "done";
				job.completedAt = new Date();
				await job.save();
			}
		},
		fail: async (error, retryAt) => {
			await save(true);
			job.errors = [
				...(job.errors ?? []),
				error instanceof Error ? error.message : String(error),
			].slice(-50);
			if (retryAt) {
				job.retryAt = retryAt;
			}
			if (!existingJobId) {
				job.status = "failed";
				job.completedAt = new Date();
			}
			await job.save();
		},
	};
}

/** Records one failed attempt on a row; gives up after MAX_ATTEMPTS. */
export async function recordFailure(
	deps: PipelineDeps,
	id: unknown,
	attempts: number,
	error: string
): Promise<boolean> {
	const next = attempts + 1;
	const failed = next >= MAX_ATTEMPTS;
	await deps.models.RawSource.updateOne(
		{ _id: id },
		{ $set: { attempts: next, lastError: error, failed } }
	);
	return failed;
}
