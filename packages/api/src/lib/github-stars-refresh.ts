/**
 * Keeps the GitHub star counts of the catalog fresh from inside the API
 * server. Once an hour it runs the star job of the scraper, which reads the
 * entries whose count was read longest ago (never read first) and reads each
 * one again after a day at the earliest. It runs next to the automatic
 * scrape and under the same switch (see auto-scrape.ts).
 */

/** How often a batch of star counts is read. */
export const STARS_TICK_MS = 60 * 60 * 1000;
/** Wait after server start before the first batch, so a deploy settles first. */
export const STARS_FIRST_TICK_MS = 5 * 60 * 1000;
/**
 * GitHub allows 60 reads an hour without a token. The batch stays under it,
 * so other readers on the same address keep some room.
 */
export const STARS_BATCH_WITHOUT_TOKEN = 50;
/** With the public-only token GitHub allows 5,000 reads an hour. */
export const STARS_BATCH_WITH_TOKEN = 1000;

export interface StarsRefreshStats {
	errors: number;
	limited: boolean;
	read: number;
	unavailable: number;
	updated: number;
}

export interface StarsRefreshDeps {
	clearTimer: (timer: unknown) => void;
	log: (line: string) => void;
	/** One batch of the star job. */
	run: (options: { limit: number }) => Promise<StarsRefreshStats>;
	/** Answers the timer; one with `unref` does not keep the server alive. */
	setTimer: (work: () => void, ms: number) => unknown;
}

export interface StarsRefresh {
	stop: () => void;
	/** One batch now; what each timer tick does. */
	tick: () => Promise<void>;
}

/** Entries one batch reads: more when the public-only token is set. */
export function starsBatchSize(
	source: Record<string, string | undefined>
): number {
	return source.GITHUB_PUBLIC_TOKEN?.trim()
		? STARS_BATCH_WITH_TOKEN
		: STARS_BATCH_WITHOUT_TOKEN;
}

/** What one batch did, as one log line. */
function batchLine(stats: StarsRefreshStats): string {
	const stopped = stats.limited ? ", stopped at the GitHub rate limit" : "";
	return `github stars: ${stats.updated} read, ${stats.unavailable} gone, ${stats.errors} failed${stopped}`;
}

export function startGithubStarsRefresh(
	source: Record<string, string | undefined>,
	deps: StarsRefreshDeps
): StarsRefresh {
	const limit = starsBatchSize(source);
	let timer: unknown = null;
	let stopped = false;
	const tick = async () => {
		try {
			const stats = await deps.run({ limit });
			// A batch with nothing due stays out of the log.
			if (stats.read > 0 || stats.limited) {
				deps.log(batchLine(stats));
			}
		} catch (error) {
			deps.log(
				`github stars: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	};
	const schedule = (ms: number) => {
		if (stopped) {
			return;
		}
		const handle = deps.setTimer(() => {
			tick().finally(() => schedule(STARS_TICK_MS));
		}, ms);
		(handle as { unref?: () => void } | null)?.unref?.();
		timer = handle;
	};
	schedule(STARS_FIRST_TICK_MS);
	deps.log(`github stars: on, up to ${limit} repositories an hour`);
	return {
		tick,
		stop: () => {
			stopped = true;
			deps.clearTimer(timer);
		},
	};
}
