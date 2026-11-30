import type { ZodSchema } from "zod";
import { type PipelineDeps, StageLimitError } from "./deps.ts";
import {
	type AttemptedRow,
	recordBatchFailure,
	type StageJob,
	type StageStats,
} from "./job.ts";
import { runPool } from "./run-pool.ts";
import type { ShareKind } from "./shares.ts";

// The frame every bulk pipeline stage shares: its options and result, the
// rows it waits for, and the pool that runs its work.

export interface StageOptions {
	batchSize?: number;
	concurrency?: number;
	jobId?: string;
	kinds?: readonly ShareKind[];
	limit?: number;
}

export interface StageResult {
	calls: number;
	errors: number;
	items: number;
	seconds: number;
	[key: string]: number;
}

export const DEFAULT_CONCURRENCY = 8;
/** RawSource filter for the share kinds a stage run is limited to. */
export function kindFilter(kinds?: readonly ShareKind[]) {
	return kinds?.length ? { kind: { $in: [...kinds] } } : {};
}

/**
 * The RawSource rows matching `waiting` (and the kinds of the run), oldest
 * first, at most options.limit, as lean documents.
 */
export function loadWaitingRows(
	deps: PipelineDeps,
	waiting: object,
	options: StageOptions,
	fields?: Record<string, 1>
	// biome-ignore lint/suspicious/noExplicitAny: lean mongoose rows
): Promise<any[]> {
	let query = deps.models.RawSource.find({
		...waiting,
		...kindFilter(options.kinds),
	}).sort({ sourceDate: 1, _id: 1 });
	if (fields) {
		query = query.select(fields);
	}
	if (options.limit) {
		query = query.limit(options.limit);
	}
	return query.lean();
}

/** One structured Claude call of a stage. */
export interface StageQuery<T> {
	model: string;
	prompt: string;
	schema: ZodSchema<T>;
	system: string;
	timeoutMs: number;
}

/**
 * Asks the model for one structured answer, counted in stats.calls, its
 * time added to stats.callSeconds whether it answers or throws.
 */
export async function askStageModel<T>(
	deps: PipelineDeps,
	stats: StageResult,
	query: StageQuery<T>
): Promise<T> {
	const callStart = Date.now();
	stats.calls++;
	try {
		const { object } = await deps.ai.queryObject(
			query.prompt,
			query.system,
			query.schema,
			query.timeoutMs,
			{ model: query.model }
		);
		return object;
	} finally {
		stats.callSeconds += (Date.now() - callStart) / 1000;
	}
}

/**
 * askStageModel for a batch of rows. A subscription limit is thrown; any
 * other error counts in stats.errors, is recorded on every row of the
 * batch and answers null.
 */
export async function askBatchModel<T>(
	deps: PipelineDeps,
	stats: StageResult,
	stage: string,
	rows: readonly AttemptedRow[],
	query: StageQuery<T>
): Promise<{ answer: T } | null> {
	try {
		return { answer: await askStageModel(deps, stats, query) };
	} catch (error) {
		await countStageError(deps, stats, error, () =>
			recordBatchFailure(deps, stage, rows, error)
		);
		return null;
	}
}

/**
 * The catch of one piece of stage work: a subscription limit is thrown
 * again so the pool stops; any other error counts in stats.errors and is
 * recorded by `record`.
 */
export async function countStageError(
	deps: PipelineDeps,
	stats: { errors: number },
	error: unknown,
	record: () => Promise<unknown>
): Promise<void> {
	if (deps.ai.limitRetryAt(error)) {
		throw error;
	}
	stats.errors++;
	await record();
}

/** One stage run over a list of items with a bounded number in flight. */
export interface StagePoolRun<T> {
	concurrency: number;
	items: readonly T[];
	/**
	 * When the work can hit a Claude subscription limit: the time it lifts,
	 * or null for any other error. Leave out for stages without AI.
	 */
	limitRetryAt?: (error: unknown) => Date | null;
	/** Called with the error that stopped the pool, before it is thrown. */
	onStop?: (error: unknown, retryAt: Date | null) => Promise<void>;
	stage: string;
	work: (item: T, index: number) => Promise<void>;
}

/**
 * Runs the work of a stage. A subscription limit stops new work, lets the
 * work in flight finish and is thrown as a StageLimitError for the stage;
 * any other error that escapes the work is thrown as it is.
 */
export async function runStagePool<T>(run: StagePoolRun<T>): Promise<void> {
	const limitRetryAt = run.limitRetryAt ?? (() => null);
	try {
		await runPool(
			run.items,
			run.concurrency,
			run.work,
			(error) => limitRetryAt(error) !== null
		);
	} catch (error) {
		const retryAt = limitRetryAt(error);
		await run.onStop?.(error, retryAt);
		throw retryAt ? new StageLimitError(run.stage, retryAt) : error;
	}
}

/** A stage run that a ScrapeJob document records. */
export interface TrackedStagePoolRun<T>
	extends Omit<StagePoolRun<T>, "onStop"> {
	job: StageJob;
	/** Date.now() when the stage started. */
	started: number;
	stats: StageStats;
}

/**
 * runStagePool for a stage with a ScrapeJob: the run time goes into
 * stats.seconds either way, a stop fails the job (with the time the limit
 * lifts), and a full run saves the last stats and finishes the job.
 */
export async function runTrackedStagePool<T>(
	run: TrackedStagePoolRun<T>
): Promise<void> {
	const time = () => {
		run.stats.seconds = (Date.now() - run.started) / 1000;
	};
	await runStagePool({
		...run,
		onStop: async (error, retryAt) => {
			time();
			await run.job.fail(error, retryAt ?? undefined);
		},
	});
	time();
	await run.job.progress(run.stats);
	await run.job.finish();
}
