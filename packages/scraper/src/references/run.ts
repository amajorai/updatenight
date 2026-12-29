/**
 * One run of the reference import: public links that the directory does not
 * have go through the same AI stages as every other import (triage, extract),
 * which decide whether the page is a tool and write its entry. Every run is
 * one ScrapeJob of sourceKind "reference" with its counts; at most one runs
 * at a time. Off unless REFERENCE_IMPORT_ENABLED is true: a run spends AI and
 * writes entries. A dry run only counts and works while it is off.
 */
import type { SourceContent } from "../bulk/content.ts";
import {
	loadPipelineDeps,
	type PipelineDeps,
	StageLimitError,
} from "../bulk/deps.ts";
import { runExtract } from "../bulk/extract.ts";
import type { ShareKind } from "../bulk/shares.ts";
import { runTriage } from "../bulk/triage.ts";
import { errorMessage } from "../error-text.ts";
import {
	loadReferenceSettings,
	MAX_REFERENCE_LIMIT,
	type ReferenceSettings,
} from "./config.ts";
import {
	planImport,
	type ReferenceCounts,
	type ReferenceDeps,
} from "./plan.ts";
import { closeArticles, dropWithdrawn, queueLinks } from "./queue.ts";

export const REFERENCE_SOURCE_KIND = "reference";
const KINDS: readonly ShareKind[] = ["reference"];
/** A run still marked running after this long died with its process. */
const STALE_RUN_MS = 3 * 60 * 60 * 1000;
/** Parallel AI calls of a run; small, the server serves visitors too. */
const AI_CONCURRENCY = 4;

export type ReferenceTrigger = "backfill" | "hand" | "schedule";

export interface ReferenceImportOptions {
	/** Every public link there is, instead of the last days only. */
	backfill?: boolean;
	/** Most links of this run; the setting when not given. */
	limit?: number;
}

export class ReferenceImportOffError extends Error {
	constructor() {
		super("REFERENCE_IMPORT_ENABLED is off");
		this.name = "ReferenceImportOffError";
	}
}

export class ReferenceImportBusyError extends Error {
	/** The running job, when it is known. */
	readonly jobId?: string;

	constructor(jobId?: string) {
		super("An import of public links is already running");
		this.name = "ReferenceImportBusyError";
		this.jobId = jobId;
	}
}

export interface ReferenceRunDeps extends ReferenceDeps {
	settings: ReferenceSettings;
}

/** Whether this process has a run in progress. */
let running = false;

export async function loadReferenceRunDeps(): Promise<ReferenceRunDeps> {
	const settings = loadReferenceSettings();
	const pipeline = await loadPipelineDeps();
	const { CommunityPost, ShowcaseProject } = await import("@updatenight/db");
	return {
		pipeline,
		settings,
		sources: { posts: CommunityPost, projects: ShowcaseProject },
	};
}

function limitOf(
	settings: ReferenceSettings,
	options: ReferenceImportOptions
): number {
	return Math.min(options.limit ?? settings.limit, MAX_REFERENCE_LIMIT);
}

/** What a run would take. Reads only: no write, no page opened, no AI. */
export async function countReferences(
	options: ReferenceImportOptions = {},
	given?: ReferenceRunDeps
): Promise<ReferenceCounts> {
	const deps = given ?? (await loadReferenceRunDeps());
	await deps.pipeline.connect();
	const { counts } = await planImport(deps, {
		backfill: options.backfill,
		limit: limitOf(deps.settings, options),
	});
	return counts;
}

/** `fetchContent` that opens each readable page once per run. */
function withPageMemory(pipeline: PipelineDeps): PipelineDeps {
	const pages = new Map<string, SourceContent>();
	return {
		...pipeline,
		fetchContent: async (url) => {
			const known = pages.get(url);
			if (known) {
				return known;
			}
			const page = await pipeline.fetchContent(url);
			if (page.state === "ok") {
				pages.set(url, page);
			}
			return page;
		},
	};
}

async function runSteps(
	deps: ReferenceRunDeps,
	jobId: string,
	options: ReferenceImportOptions
): Promise<void> {
	const pipeline = withPageMemory(deps.pipeline);
	const { ScrapeJob } = pipeline.models;
	// No page is opened for a run that could not ask the model afterwards.
	pipeline.ai.requireLogin();
	const limit = limitOf(deps.settings, options);
	const withdrawn = await dropWithdrawn({ ...deps, pipeline });
	const { counts, take } = await planImport(
		{ ...deps, pipeline },
		{ backfill: options.backfill, limit }
	);
	const queue = await queueLinks(pipeline, take);
	await ScrapeJob.updateOne(
		{ _id: jobId },
		{
			$set: {
				inputSize: counts.taking,
				"stats.references": { ...counts, ...queue, withdrawn },
			},
		}
	);
	const stage = { concurrency: AI_CONCURRENCY, jobId, kinds: KINDS, limit };
	await runTriage(pipeline, stage);
	const extract = await runExtract(pipeline, stage);
	const articles = await closeArticles(pipeline);
	await ScrapeJob.updateOne(
		{ _id: jobId },
		{
			$set: {
				extractedCount: extract.written,
				"stats.articles": articles,
			},
		}
	);
}

async function finishJob(
	pipeline: PipelineDeps,
	jobId: string,
	error: unknown
): Promise<void> {
	await pipeline.models.ScrapeJob.updateOne(
		{ _id: jobId },
		{
			$set: {
				completedAt: pipeline.now(),
				stage: REFERENCE_SOURCE_KIND,
				status: error ? "failed" : "done",
				...(error instanceof StageLimitError ? { retryAt: error.retryAt } : {}),
			},
			...(error ? { $push: { errors: errorMessage(error) } } : {}),
		}
	);
}

/** Marks runs left running by a stopped process as failed; answers the live one. */
async function liveRun(pipeline: PipelineDeps): Promise<string | null> {
	const { ScrapeJob } = pipeline.models;
	const unfinished = { sourceKind: REFERENCE_SOURCE_KIND, status: "running" };
	await ScrapeJob.updateMany(
		{
			...unfinished,
			createdAt: { $lt: new Date(pipeline.now().getTime() - STALE_RUN_MS) },
		},
		{
			$set: { completedAt: pipeline.now(), status: "failed" },
			$push: { errors: "Stopped without finishing (the process ended)" },
		}
	);
	const live = await ScrapeJob.findOne(unfinished).select({ _id: 1 }).lean();
	return live ? String(live._id) : null;
}

async function createJob(
	pipeline: PipelineDeps,
	trigger: ReferenceTrigger
): Promise<string> {
	await pipeline.connect();
	const live = await liveRun(pipeline);
	if (live) {
		throw new ReferenceImportBusyError(live);
	}
	const job = await pipeline.models.ScrapeJob.create({
		status: "running",
		sourceKind: REFERENCE_SOURCE_KIND,
		stage: REFERENCE_SOURCE_KIND,
		inputSize: 0,
		extractedCount: 0,
		errors: [],
		stats: { trigger },
	});
	return String(job._id);
}

/**
 * Starts a run and answers its job id at once; `done` settles when the run
 * ends and never rejects (the outcome is on the job). Throws
 * ReferenceImportOffError while the switch is off and
 * ReferenceImportBusyError while a run is in progress.
 */
export async function startReferenceImport(
	trigger: ReferenceTrigger,
	options: ReferenceImportOptions = {},
	given?: ReferenceRunDeps
): Promise<{ done: Promise<void>; jobId: string }> {
	if (!(given?.settings ?? loadReferenceSettings()).enabled) {
		throw new ReferenceImportOffError();
	}
	if (running) {
		throw new ReferenceImportBusyError();
	}
	// Set before the first wait, so two calls at the same moment start one run.
	running = true;
	const free = () => {
		running = false;
	};
	try {
		const deps = given ?? (await loadReferenceRunDeps());
		const { pipeline } = deps;
		const jobId = await createJob(pipeline, trigger);
		pipeline.log(`reference import ${jobId} started (${trigger})`);
		const done = runSteps(deps, jobId, options)
			.then(
				() => finishJob(pipeline, jobId, null),
				(error: unknown) => {
					pipeline.log(
						`reference import ${jobId} failed: ${errorMessage(error)}`
					);
					return finishJob(pipeline, jobId, error);
				}
			)
			.catch((error: unknown) =>
				pipeline.log(
					`reference import ${jobId} could not be saved: ${errorMessage(error)}`
				)
			)
			.finally(free);
		return { done, jobId };
	} catch (error) {
		free();
		throw error;
	}
}

/**
 * What a scheduler tick does: starts a run when the interval has passed since
 * the last scheduled one. A run by hand does not move the clock. Answers
 * whether it started; the run goes on after this answers.
 */
export async function runReferenceImportIfDue(
	settings: ReferenceSettings,
	given?: ReferenceRunDeps
): Promise<boolean> {
	if (running) {
		return false;
	}
	const deps = given ?? { ...(await loadReferenceRunDeps()), settings };
	const { pipeline } = deps;
	await pipeline.connect();
	const last = await pipeline.models.ScrapeJob.findOne({
		sourceKind: REFERENCE_SOURCE_KIND,
		"stats.trigger": "schedule",
	})
		.sort({ createdAt: -1 })
		.select({ createdAt: 1 })
		.lean();
	const lastAt = last?.createdAt ? new Date(last.createdAt).getTime() : 0;
	const due = lastAt + settings.intervalHours * 60 * 60 * 1000;
	if (due > pipeline.now().getTime()) {
		return false;
	}
	try {
		await startReferenceImport("schedule", {}, deps);
		return true;
	} catch (error) {
		if (error instanceof ReferenceImportBusyError) {
			return false;
		}
		throw error;
	}
}
