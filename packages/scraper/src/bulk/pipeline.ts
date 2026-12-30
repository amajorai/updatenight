import { errorMessage } from "../error-text.ts";
import {
	claimImportJob,
	claimJob,
	importClaim,
	withSignOfLife,
} from "../job-life.ts";
import {
	loadPipelineDeps,
	type PipelineDeps,
	StageLimitError,
} from "./deps.ts";
import { runExtract } from "./extract.ts";
import { bulkRowFilter, pipelineCounts } from "./job.ts";
import { runNews } from "./news.ts";
import type { ShareKind } from "./shares.ts";
import type { StageResult } from "./stage-run.ts";
import { runTriage } from "./triage.ts";

export interface PipelineOptions {
	concurrency?: number;
	jobId?: string;
	kinds?: readonly ShareKind[];
	/** Upper bound for each AI stage. */
	limit?: number;
}

export interface PipelineResult {
	extract: StageResult;
	news: StageResult;
	triage: StageResult;
}

/** Stages 2 to 4 in order: triage, extract, news. */
export async function runPipeline(
	deps: PipelineDeps,
	options: PipelineOptions = {}
): Promise<PipelineResult> {
	const stageOptions = {
		concurrency: options.concurrency,
		jobId: options.jobId,
		kinds: options.kinds,
		limit: options.limit,
	};
	const triage = await runTriage(deps, stageOptions);
	const extract = await runExtract(deps, stageOptions);
	const news = await runNews(deps, stageOptions);
	return { triage, extract, news };
}

/**
 * Runs the AI stages for an admin import job and records the outcome on
 * that job. Used by runDiscordImport and runTelegramImport.
 */
export async function runPipelineForJob(
	jobId: string,
	options: Omit<PipelineOptions, "jobId">,
	deps?: PipelineDeps
): Promise<PipelineResult> {
	const resolved = deps ?? (await loadPipelineDeps());
	await resolved.connect();
	const { ScrapeJob } = resolved.models;
	try {
		const result = await runPipeline(resolved, { ...options, jobId });
		const job = await ScrapeJob.findById(jobId);
		if (job) {
			job.extractedCount = result.extract.written + result.news.written;
			job.stats = {
				...(job.stats ?? {}),
				pipeline: await pipelineCounts(resolved.models),
			};
			job.markModified?.("stats");
			await job.save();
		}
		return result;
	} catch (error) {
		if (error instanceof StageLimitError) {
			resolved.log(error.message);
		}
		throw error;
	}
}

export interface RunOneResult {
	errors: string[];
	jobId: string;
	status: string;
	url: string;
}

/**
 * Processes the next waiting item of `kind` through the pipeline. Kept for
 * callers of the old one-at-a-time import; `url` is empty when nothing is
 * left, and when an import of this kind already runs: the answer is then
 * that job.
 */
export async function runOneJob(
	kind: ShareKind,
	given?: PipelineDeps
): Promise<RunOneResult> {
	const deps = given ?? (await loadPipelineDeps());
	await deps.connect();
	const { ScrapeJob, RawSource } = deps.models;
	const claimed = await claimJob(ScrapeJob, importClaim(kind), {
		status: "running",
		sourceKind: kind,
		inputSize: 1,
		extractedCount: 0,
		errors: [],
	});
	if (!claimed.started) {
		return { jobId: claimed.jobId, status: "running", errors: [], url: "" };
	}
	const { job, jobId } = claimed;
	const next = await RawSource.findOne({
		$and: [
			bulkRowFilter([kind]),
			{ $or: [{ triage: { $exists: false } }, { processed: false }] },
		],
		failed: { $ne: true },
	})
		.sort({ sourceDate: 1, _id: 1 })
		.lean();
	if (!next) {
		job.status = "done";
		job.completedAt = new Date();
		await job.save();
		return { jobId, status: "done", errors: [], url: "" };
	}
	try {
		const result = await withSignOfLife(ScrapeJob, jobId, () =>
			runPipeline(deps, { kinds: [kind], limit: 1, jobId })
		);
		job.status = "done";
		job.extractedCount = result.extract.written + result.news.written;
	} catch (error) {
		job.status = "failed";
		job.errors = [errorMessage(error)];
	}
	job.completedAt = new Date();
	await job.save();
	return {
		jobId,
		status: job.status,
		errors: job.errors ?? [],
		url: String(next.url ?? ""),
	};
}

/**
 * Starts the AI stages for every waiting item of `kind` in the background
 * and returns the job id at once. While an import of this kind runs, the
 * answer is its job id and nothing is started.
 */
export async function claimAndRun(
	kind: ShareKind,
	given?: PipelineDeps
): Promise<string> {
	const deps = given ?? (await loadPipelineDeps());
	await deps.connect();
	const { ScrapeJob } = deps.models;
	const waiting = await deps.models.RawSource.countDocuments({
		...bulkRowFilter([kind]),
		processed: false,
	});
	const { jobId, started } = await claimImportJob(ScrapeJob, kind, waiting);
	if (!started) {
		return jobId;
	}
	withSignOfLife(ScrapeJob, jobId, () =>
		runPipelineForJob(jobId, { kinds: [kind] }, deps)
	)
		.then(async () => {
			await ScrapeJob.updateOne(
				{ _id: jobId },
				{ $set: { status: "done", completedAt: new Date() } }
			);
		})
		.catch(async (error: unknown) => {
			await ScrapeJob.updateOne(
				{ _id: jobId },
				{
					$set: { status: "failed", completedAt: new Date() },
					$push: {
						errors: errorMessage(error),
					},
				}
			);
		});
	return jobId;
}
