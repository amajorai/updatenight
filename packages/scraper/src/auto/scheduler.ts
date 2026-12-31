/**
 * Runs the automatic scrape from inside the API server. Every TICK_MS it
 * looks at when the last run started (in the database, so a restart or a
 * deploy does not reset the clock) and starts one when
 * AUTO_SCRAPE_INTERVAL_HOURS have passed. A run that failed or was cut off by
 * a restart is tried again sooner (nextRunAt in src/job-life.ts). Off unless
 * AUTO_SCRAPE_ENABLED is true. A wrong setting is logged once and the
 * scheduler stays off.
 */
import { errorMessage } from "../error-text.ts";
import { type AutoSettings, loadAutoSettings } from "./config.ts";

/** How often the scheduler looks whether a run is due. */
export const TICK_MS = 10 * 60 * 1000;
/** Wait after server start before the first look, so a deploy settles first. */
export const FIRST_TICK_MS = 2 * 60 * 1000;

export interface SchedulerDeps {
	clearTimer: (timer: unknown) => void;
	log: (line: string) => void;
	/** Starts a run when one is due; answers whether one started. */
	runIfDue: (settings: AutoSettings) => Promise<boolean>;
	setTimer: (work: () => void, ms: number) => { unref?: () => void };
}

export interface Scheduler {
	stop: () => void;
	/** One look now; what each timer tick does. */
	tick: () => Promise<void>;
}

export function startAutoScrapeScheduler(
	source: Record<string, string | undefined>,
	deps: SchedulerDeps
): Scheduler | null {
	let settings: AutoSettings;
	try {
		settings = loadAutoSettings(source);
	} catch (error) {
		deps.log(`auto scrape: scheduler off, ${errorMessage(error)}`);
		return null;
	}
	if (!settings.enabled) {
		return null;
	}
	let timer: unknown = null;
	let stopped = false;
	const tick = async () => {
		try {
			await deps.runIfDue(settings);
		} catch (error) {
			deps.log(`auto scrape: ${errorMessage(error)}`);
		}
	};
	const schedule = (ms: number) => {
		if (stopped) {
			return;
		}
		const handle = deps.setTimer(() => {
			tick().finally(() => schedule(TICK_MS));
		}, ms);
		handle.unref?.();
		timer = handle;
	};
	schedule(FIRST_TICK_MS);
	deps.log(
		`auto scrape: scheduler on, a run every ${settings.intervalHours} h`
	);
	return {
		tick,
		stop: () => {
			stopped = true;
			deps.clearTimer(timer);
		},
	};
}
