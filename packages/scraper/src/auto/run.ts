/**
 * One automatic scrape run: news feeds and trending tools are read, the
 * new ones stored as bulk rows, and the AI stages (triage, extract, news)
 * turn the waiting feed and trending rows into news and catalog entries.
 * The channels of AUTO_SCRAPE_CHANNELS are read and worked through as well.
 * Every run is one ScrapeJob of sourceKind "auto"; at most one runs at a
 * time, across the server and the command line.
 */

import {
	loadPipelineDeps,
	type PipelineDeps,
	StageLimitError,
} from "../bulk/deps.ts";
import { loadEntryIndex } from "../bulk/extract.ts";
import { type IngestResult, ingestMessages } from "../bulk/ingest.ts";
import { pipelineCounts } from "../bulk/job.ts";
import { type PipelineResult, runPipeline } from "../bulk/pipeline.ts";
import type { SourceMessage } from "../bulk/shares.ts";
import type { StageResult } from "../bulk/stage-run.ts";
import { errorMessage } from "../error-text.ts";
import type { MakerBackfillResult } from "../makers/backfill.ts";
import type { OutletBackfillResult } from "../outlets/backfill.ts";
import { sleep } from "../sleep.ts";
import { mongoCandidateStore } from "./candidate-store.ts";
import {
	type ChannelReaders,
	type ChannelsResult,
	ingestChannelsStep,
} from "./channels-step.ts";
import { type CompileStepResult, compileStep } from "./compile-step.ts";
import { type AutoSettings, loadAutoSettings } from "./config.ts";
import { createFetchText, type FetchText } from "./http.ts";
import { linkMakersStep } from "./makers-step.ts";
import { collectNewsStories, type NewsStepStats } from "./news-step.ts";
import { linkOutletsStep } from "./outlets-step.ts";
import {
	fetchGithubTrending,
	fetchShowHn,
	mergeCandidates,
} from "./trending-sources.ts";
import {
	collectTrendingTools,
	type TrendingStepStats,
} from "./trending-step.ts";
import { searchYoutube } from "./youtube.ts";

export const AUTO_SOURCE_KIND = "auto";
export type AutoTrigger = "schedule" | "admin" | "cli";
/** A run still marked running after this long died with its process. */
const STALE_RUN_MS = 3 * 60 * 60 * 1000;
/** Parallel AI calls of a run; small, the server serves visitors too. */
const AI_CONCURRENCY = 4;
const MAX_ERRORS = 50;

export interface AutoRunStats {
	/** What the channels of AUTO_SCRAPE_CHANNELS gave; unset when none is read. */
	channels?: ChannelsResult;
	/** Articles compiled from several sources; unset when there was nothing. */
	compiled?: CompileStepResult;
	feeds: NewsStepStats;
	ingest: { feed?: IngestResult; trending?: IngestResult };
	/** Tools that were given their maker's profile; unset when none. */
	makers?: MakerBackfillResult;
	/** Stories that were given their outlet's profile; unset when none. */
	outlets?: OutletBackfillResult;
	pipeline?: PipelineResult;
	trending: TrendingStepStats;
	trigger: AutoTrigger;
}

export interface AutoRunDeps {
	candidateModel: unknown;
	/** How each channel is read; the real sources by default. */
	channelReaders?: ChannelReaders;
	fetchText: FetchText;
	pipeline: PipelineDeps;
	settings: AutoSettings;
}

export class AutoRunBusyError extends Error {
	/** The running job, when it is known. */
	readonly jobId?: string;

	constructor(jobId?: string) {
		super(
			jobId
				? `An automatic scrape is already running (job ${jobId})`
				: "An automatic scrape is already running in this process"
		);
		this.name = "AutoRunBusyError";
		this.jobId = jobId;
	}
}

let localRun: Promise<unknown> | null = null;

export async function loadAutoRunDeps(): Promise<AutoRunDeps> {
	const settings = loadAutoSettings();
	const pipeline = await loadPipelineDeps();
	const db = await import("@updatenight/db");
	return {
		settings,
		pipeline,
		candidateModel: db.TrendingCandidate,
		fetchText: createFetchText(),
	};
}

/** Titles of news stored since `since`, and of feed rows still waiting. */
async function knownTitles(deps: PipelineDeps, since: Date): Promise<string[]> {
	const { News, RawSource } = deps.models;
	const [news, rows] = await Promise.all([
		News.find({ postedAt: { $gte: since } })
			.select({ title: 1 })
			.lean(),
		RawSource.find({ kind: "feed", createdAt: { $gte: since } })
			.select({ "rawPayload.embeds": 1 })
			.lean(),
	]);
	return [
		...news.map((item: { title?: string }) => item.title ?? ""),
		...rows.map(
			(row: { rawPayload?: { embeds?: Array<{ title?: string }> } }) =>
				row.rawPayload?.embeds?.[0]?.title ?? ""
		),
	].filter(Boolean);
}

async function trendingStep(
	deps: AutoRunDeps,
	now: Date
): Promise<{ messages: SourceMessage[]; stats: TrendingStepStats }> {
	const sourceErrors: string[] = [];
	const onError = (error: unknown) => sourceErrors.push(errorMessage(error));
	const [github, showHn] = await Promise.all([
		fetchGithubTrending(deps.fetchText, onError),
		fetchShowHn(deps.fetchText, onError),
	]);
	const catalog = await loadEntryIndex(deps.pipeline);
	return collectTrendingTools(
		{
			now,
			rules: deps.settings.trending,
			store: mongoCandidateStore(deps.candidateModel),
			inCatalog: (url) => catalog.find([url]) !== null,
			searchVideos: (query) => searchYoutube(deps.fetchText, query),
			pause: sleep,
		},
		mergeCandidates([github, showHn]),
		sourceErrors
	);
}

async function ingest(
	deps: PipelineDeps,
	messages: readonly SourceMessage[]
): Promise<IngestResult | undefined> {
	return messages.length > 0 ? await ingestMessages(deps, messages) : undefined;
}

/**
 * Sets fields of the run's job with dotted paths, so the stats the AI
 * stages save on the same job are kept.
 */
function jobWriter(pipeline: PipelineDeps, jobId: string) {
	return async (fields: Record<string, unknown>, push?: string) => {
		await pipeline.models.ScrapeJob.updateOne(
			{ _id: jobId },
			{
				$set: fields,
				...(push
					? { $push: { errors: { $each: [push], $slice: -MAX_ERRORS } } }
					: {}),
			}
		);
	};
}

function addStage(a: StageResult, b: StageResult): StageResult {
	const sum: StageResult = { ...a };
	for (const [key, value] of Object.entries(b)) {
		sum[key] = (sum[key] ?? 0) + value;
	}
	return sum;
}

function addPass(a: PipelineResult, b: PipelineResult): PipelineResult {
	return {
		triage: addStage(a.triage, b.triage),
		extract: addStage(a.extract, b.extract),
		news: addStage(a.news, b.news),
	};
}

/**
 * The AI stages over the waiting rows: trending tools first, so a busy
 * news day cannot crowd them out of the limit, then the feed stories, then
 * the links of the channels, when any is read. The passes are added up in
 * stats.ai.
 */
async function runAiStages(
	deps: AutoRunDeps,
	jobId: string
): Promise<PipelineResult> {
	const options = {
		limit: deps.settings.aiLimit,
		concurrency: AI_CONCURRENCY,
		jobId,
	};
	const tools = await runPipeline(deps.pipeline, {
		...options,
		kinds: ["trending"],
	});
	const stories = await runPipeline(deps.pipeline, {
		...options,
		kinds: ["feed"],
	});
	const result = addPass(tools, stories);
	const channels = deps.settings.channels ?? [];
	if (channels.length === 0) {
		return result;
	}
	return addPass(
		result,
		await runPipeline(deps.pipeline, { ...options, kinds: channels })
	);
}

/** The steps of a run; each step's stats are saved as soon as it ends. */
async function runSteps(
	deps: AutoRunDeps,
	jobId: string,
	trigger: AutoTrigger
): Promise<AutoRunStats> {
	const { pipeline } = deps;
	const write = jobWriter(pipeline, jobId);
	const now = pipeline.now();
	const news = await collectNewsStories(
		{
			fetchText: deps.fetchText,
			knownTitles: (since) => knownTitles(pipeline, since),
			now,
		},
		deps.settings.feeds
	);
	const feedIngest = await ingest(pipeline, news.messages);
	await write({
		"stats.feeds": news.stats,
		"stats.ingest.feed": feedIngest ?? null,
	});
	const trending = await trendingStep(deps, now);
	const trendingIngest = await ingest(pipeline, trending.messages);
	await write({
		"stats.trending": trending.stats,
		"stats.ingest.trending": trendingIngest ?? null,
		inputSize: news.messages.length + trending.messages.length,
	});
	const channels = deps.settings.channels?.length
		? await ingestChannelsStep(
				pipeline,
				deps.settings.channels,
				write,
				deps.channelReaders
			)
		: undefined;
	const outlets = await linkOutletsStep(pipeline, write);
	const makers = deps.settings.makersSweep
		? await linkMakersStep(pipeline, write)
		: undefined;
	const result = await runAiStages(deps, jobId);
	await write({
		"stats.ai": result,
		extractedCount: result.extract.written + result.news.written,
	});
	const compiled = await compileStep(
		pipeline,
		deps.settings,
		news.repeated,
		write
	);
	return {
		trigger,
		feeds: news.stats,
		trending: trending.stats,
		ingest: { feed: feedIngest, trending: trendingIngest },
		...(channels ? { channels } : {}),
		...(outlets ? { outlets } : {}),
		...(makers ? { makers } : {}),
		...(compiled ? { compiled } : {}),
		pipeline: result,
	};
}

async function finishJob(
	pipeline: PipelineDeps,
	jobId: string,
	error: unknown
): Promise<void> {
	const counts = await pipelineCounts(pipeline.models).catch(() => undefined);
	await jobWriter(pipeline, jobId)(
		{
			status: error ? "failed" : "done",
			stage: "auto",
			completedAt: new Date(),
			...(counts ? { "stats.counts": counts } : {}),
			...(error instanceof StageLimitError ? { retryAt: error.retryAt } : {}),
		},
		error ? errorMessage(error) : undefined
	);
}

/** Marks runs left running by a stopped process as failed; answers the live one. */
async function liveRun(pipeline: PipelineDeps): Promise<string | null> {
	const { ScrapeJob } = pipeline.models;
	const staleBefore = new Date(pipeline.now().getTime() - STALE_RUN_MS);
	await ScrapeJob.updateMany(
		{
			sourceKind: AUTO_SOURCE_KIND,
			status: "running",
			createdAt: { $lt: staleBefore },
		},
		{
			$set: { status: "failed", completedAt: pipeline.now() },
			$push: { errors: "Stopped without finishing (the process ended)" },
		}
	);
	const live = await ScrapeJob.findOne({
		sourceKind: AUTO_SOURCE_KIND,
		status: "running",
	})
		.select({ _id: 1 })
		.lean();
	return live ? String(live._id) : null;
}

/**
 * Starts a run and answers its job id at once; `done` settles when the run
 * ends and never rejects (the outcome is on the job). Throws
 * AutoRunBusyError when a run is in progress.
 */
export async function startAutoScrape(
	trigger: AutoTrigger,
	given?: AutoRunDeps
): Promise<{ done: Promise<void>; jobId: string }> {
	if (localRun) {
		throw new AutoRunBusyError();
	}
	const deps = given ?? (await loadAutoRunDeps());
	const { pipeline } = deps;
	await pipeline.connect();
	const live = await liveRun(pipeline);
	if (live) {
		throw new AutoRunBusyError(live);
	}
	const job = await pipeline.models.ScrapeJob.create({
		status: "running",
		sourceKind: AUTO_SOURCE_KIND,
		stage: "auto",
		inputSize: 0,
		extractedCount: 0,
		errors: [],
		stats: { trigger },
	});
	const jobId = String(job._id);
	pipeline.log(`auto scrape ${jobId} started (${trigger})`);
	let outcome = "done";
	const done = runSteps(deps, jobId, trigger)
		.then(
			() => finishJob(pipeline, jobId, null),
			(error: unknown) => {
				outcome = `failed: ${errorMessage(error)}`;
				return finishJob(pipeline, jobId, error);
			}
		)
		.then(
			() => pipeline.log(`auto scrape ${jobId} ${outcome}`),
			(error: unknown) =>
				pipeline.log(
					`auto scrape ${jobId} could not be saved: ${errorMessage(error)}`
				)
		)
		.finally(() => {
			localRun = null;
		});
	localRun = done;
	return { jobId, done };
}

/** A whole run, for the command line and the scheduler. */
export async function runAutoScrape(
	trigger: AutoTrigger,
	deps?: AutoRunDeps
): Promise<string> {
	const { jobId, done } = await startAutoScrape(trigger, deps);
	await done;
	return jobId;
}

/** When the next scheduled run is due: now when no run happened yet. */
export async function nextAutoRunAt(
	// biome-ignore lint/suspicious/noExplicitAny: mongoose model
	scrapeJobModel: any,
	settings: Pick<AutoSettings, "intervalHours">
): Promise<Date> {
	const last = await scrapeJobModel
		.findOne({
			sourceKind: AUTO_SOURCE_KIND,
		})
		.sort({ createdAt: -1 })
		.select({ createdAt: 1 })
		.lean();
	const lastAt = last?.createdAt ? new Date(last.createdAt).getTime() : 0;
	return new Date(lastAt + settings.intervalHours * 60 * 60 * 1000);
}

/**
 * What a scheduler tick does: starts a run when the interval has passed
 * since the last one and no run is in progress. Answers whether it started.
 * The run goes on after this answers.
 */
export async function runAutoScrapeIfDue(
	settings: AutoSettings
): Promise<boolean> {
	const deps = { ...(await loadAutoRunDeps()), settings };
	await deps.pipeline.connect();
	const due = await nextAutoRunAt(deps.pipeline.models.ScrapeJob, settings);
	if (due.getTime() > deps.pipeline.now().getTime()) {
		return false;
	}
	try {
		await startAutoScrape("schedule", deps);
		return true;
	} catch (error) {
		if (error instanceof AutoRunBusyError) {
			return false;
		}
		throw error;
	}
}
