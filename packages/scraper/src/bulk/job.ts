import type { PipelineCounts } from "@updatenight/types";
import type { PipelineDeps } from "./deps.ts";
import { errorText, MAX_ATTEMPTS } from "./deps.ts";
import { GITHUB_STARS_CHANNEL, type ShareKind } from "./shares.ts";

export const BULK_KINDS = [
	"discord",
	"telegram",
	"github",
] as const satisfies readonly ShareKind[];

/**
 * RawSource filter for rows of `kinds` the bulk pipeline owns. A github row
 * belongs to it only when it came from the stars source: older github rows
 * of the one-at-a-time import are left alone.
 */
export function bulkRowFilter(kinds: readonly ShareKind[] = BULK_KINDS) {
	const chat = kinds.filter((kind) => kind !== "github");
	const clauses: object[] = [];
	if (chat.length > 0) {
		clauses.push({ kind: { $in: chat } });
	}
	if (kinds.includes("github")) {
		clauses.push({
			kind: "github",
			"rawPayload.channelName": GITHUB_STARS_CHANNEL,
		});
	}
	return {
		$or: clauses.length > 0 ? clauses : [{ kind: { $in: [] } }],
		mergedInto: { $exists: false },
	};
}

/** RawSource filter for every row the bulk pipeline owns. */
export const BULK_FILTER = bulkRowFilter();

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

/** Marks a row as skipped for the reason, done and with no failed attempts. */
export async function markSkipped(
	deps: PipelineDeps,
	row: { _id: unknown },
	reason: string
): Promise<void> {
	await deps.models.RawSource.updateOne(
		{ _id: row._id },
		{
			$set: {
				"triage.type": "skip",
				"triage.skipReason": reason,
				processed: true,
				attempts: 0,
			},
			$unset: { lastError: "" },
		}
	);
}

/** A RawSource row as the failure counter sees it. */
export interface AttemptedRow {
	_id: unknown;
	attempts?: number;
}

/** Records one failed attempt on a row; gives up after MAX_ATTEMPTS. */
export async function recordFailure(
	deps: PipelineDeps,
	row: AttemptedRow,
	error: string
): Promise<boolean> {
	const next = (row.attempts ?? 0) + 1;
	const failed = next >= MAX_ATTEMPTS;
	await deps.models.RawSource.updateOne(
		{ _id: row._id },
		{ $set: { attempts: next, lastError: error, failed } }
	);
	return failed;
}

/**
 * Logs a batch the model could not answer and records one failed attempt
 * on each of its rows, all under the stage name.
 */
export async function recordBatchFailure(
	deps: PipelineDeps,
	stage: string,
	rows: readonly AttemptedRow[],
	error: unknown
): Promise<void> {
	const message = errorText(error);
	deps.log(`${stage}: batch failed: ${message}`);
	for (const row of rows) {
		await recordFailure(deps, row, `${stage}: ${message}`);
	}
}
