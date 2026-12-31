/**
 * Runs the reference import from inside the API server, as the automatic
 * scrape does (src/auto/scheduler.ts): a look every ten minutes, a run when
 * REFERENCE_IMPORT_INTERVAL_HOURS have passed since the last one, sooner when
 * that one broke off. Off unless REFERENCE_IMPORT_ENABLED is true. A wrong
 * setting is logged once and the scheduler stays off.
 */
import {
	FIRST_TICK_MS,
	type Scheduler,
	type SchedulerDeps,
	TICK_MS,
} from "../auto/scheduler.ts";
import { errorMessage } from "../error-text.ts";
import { loadReferenceSettings, type ReferenceSettings } from "./config.ts";

export interface ReferenceSchedulerDeps
	extends Omit<SchedulerDeps, "runIfDue"> {
	/** Starts a run when one is due; answers whether one started. */
	runIfDue: (settings: ReferenceSettings) => Promise<boolean>;
}

export function startReferenceImportScheduler(
	source: Record<string, string | undefined>,
	deps: ReferenceSchedulerDeps
): Scheduler | null {
	let settings: ReferenceSettings;
	try {
		settings = loadReferenceSettings(source);
	} catch (error) {
		deps.log(`scheduler off, ${errorMessage(error)}`);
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
			deps.log(errorMessage(error));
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
		`scheduler on, a run every ${settings.intervalHours} h, at most ${settings.limit} links each`
	);
	return {
		tick,
		stop: () => {
			stopped = true;
			deps.clearTimer(timer);
		},
	};
}
