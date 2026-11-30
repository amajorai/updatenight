import { StageLimitError } from "./deps.ts";
import type { StageJob, StageStats } from "./job.ts";
import { runPool } from "./run-pool.ts";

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
