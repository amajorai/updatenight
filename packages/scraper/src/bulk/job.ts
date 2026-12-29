import type { PipelineCounts } from "@updatenight/types";
import { errorMessage, errorText } from "../error-text.ts";
import type { PipelineDeps } from "./deps.ts";
import { MAX_ATTEMPTS } from "./deps.ts";
import { classifyFailure, gaveUpFields } from "./failure-causes.ts";
import { GITHUB_STARS_CHANNEL, type ShareKind } from "./shares.ts";

export const BULK_KINDS = [
	"discord",
	"telegram",
	"github",
	"feed",
	"reference",
	"trending",
] as const satisfies readonly ShareKind[];

/**
 * The kinds a run of its own stores and takes through the AI stages: `bulk
 * auto`, and the reference import (src/references).
 */
export const AUTO_KINDS = [
	"feed",
	"reference",
	"trending",
] as const satisfies readonly ShareKind[];

/**
 * The kinds `bulk all` runs when no --kind is given: the chat and stars
 * rows, never the auto scrape's, so both can run at once without working
 * the same rows twice.
 */
export const BULK_ALL_DEFAULT_KINDS: readonly ShareKind[] = BULK_KINDS.filter(
	(kind) => !(AUTO_KINDS as readonly ShareKind[]).includes(kind)
);

/** `--kind discord,feed` for the AI stages; "all" means every bulk kind. */
export function parseShareKinds(value: string | undefined): ShareKind[] {
	const parts = (value ?? "")
		.split(",")
		.map((part) => part.trim())
		.filter(Boolean);
	if (parts.length === 1 && parts[0] === "all") {
		return [...BULK_KINDS];
	}
	const known = BULK_KINDS as readonly string[];
	if (parts.length === 0 || !parts.every((part) => known.includes(part))) {
		throw new Error(
			`--kind needs a comma list of ${BULK_KINDS.join(", ")}, or all`
		);
	}
	return [...new Set(parts)] as ShareKind[];
}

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

/** The RawSource filter behind each pipeline count, in display order. */
function countFilters(): Record<keyof PipelineCounts, object> {
	return {
		ingested: BULK_FILTER,
		triaged: { ...BULK_FILTER, triage: { $exists: true } },
		catalog: { ...BULK_FILTER, "triage.type": "catalog" },
		news: { ...BULK_FILTER, "triage.type": "news" },
		skipped: { ...BULK_FILTER, "triage.type": "skip" },
		extracted: { ...BULK_FILTER, entryId: { $exists: true } },
		newsWritten: { ...BULK_FILTER, newsId: { $exists: true } },
		failed: { ...BULK_FILTER, failed: true },
		waitingTriage: WAITING_TRIAGE,
		waitingExtract: waitingFor("catalog"),
		waitingNews: waitingFor("news"),
	};
}

/** Pipeline counts for the console and the admin Scrape page. */
export async function pipelineCounts(
	models: PipelineDeps["models"]
): Promise<PipelineCounts> {
	const { RawSource } = models;
	const counts = await Promise.all(
		Object.entries(countFilters()).map(
			async ([name, filter]) =>
				[name, await RawSource.countDocuments(filter)] as const
		)
	);
	return Object.fromEntries(counts) as PipelineCounts;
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
			job.errors = [...(job.errors ?? []), errorMessage(error)].slice(-50);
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

/**
 * Records one failed attempt on a row; gives up after MAX_ATTEMPTS. A row
 * that gives up on a cause of the item itself (unreadable page, no model
 * answer, repo gone) is skipped with that reason; any other cause leaves
 * it failed. The error is kept either way.
 */
export async function recordFailure(
	deps: PipelineDeps,
	row: AttemptedRow,
	error: string
): Promise<boolean> {
	const next = (row.attempts ?? 0) + 1;
	const gaveUp = next >= MAX_ATTEMPTS;
	const skipReason = gaveUp ? classifyFailure(error).skipReason : null;
	await deps.models.RawSource.updateOne(
		{ _id: row._id },
		{
			$set: {
				attempts: next,
				lastError: error,
				...(skipReason ? gaveUpFields(skipReason) : { failed: gaveUp }),
			},
		}
	);
	return gaveUp;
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
