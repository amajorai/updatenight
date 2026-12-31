import { serverStop } from "@updatenight/config/server-stop";
import { domainRatingConfig, type EnvSource } from "./config.ts";

/**
 * Runs the domain rating check (job.ts) from inside the API server. It looks
 * every hour, but the source is asked once a day: the other looks find the
 * day done, or send an email that failed before. It starts only while
 * OPEN_PAGE_RANK_API_KEY is set.
 */

export const RATING_TICK_MS = 60 * 60 * 1000;
/** Wait after server start, so a deploy settles first. */
export const RATING_FIRST_TICK_MS = 4 * 60 * 1000;

export interface RatingSchedulerDeps {
	clearTimer: (timer: unknown) => void;
	log: (line: string) => void;
	run: () => Promise<unknown>;
	setTimer: (work: () => void, ms: number) => unknown;
}

export function startDomainRating(deps: RatingSchedulerDeps) {
	let timer: unknown = null;
	let stopped = false;
	const tick = async () => {
		try {
			await deps.run();
		} catch (error) {
			deps.log(
				`check failed: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	};
	const schedule = (ms: number) => {
		if (stopped) {
			return;
		}
		const handle = deps.setTimer(() => {
			tick().finally(() => schedule(RATING_TICK_MS));
		}, ms);
		(handle as { unref?: () => void } | null)?.unref?.();
		timer = handle;
	};
	schedule(RATING_FIRST_TICK_MS);
	return {
		tick,
		stop: () => {
			stopped = true;
			deps.clearTimer(timer);
		},
	};
}

/** Returns whether the schedule started. */
export async function startDomainRatingInServer(
	source: EnvSource = process.env
): Promise<boolean> {
	if (!domainRatingConfig(source)) {
		return false;
	}
	const { checkDomainRating } = await import("./job.ts");
	startDomainRating({
		clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
		log: (line) => console.info(`[domain-rating] ${line}`),
		run: () =>
			serverStop.hold("domain rating", () => checkDomainRating(source)),
		setTimer: serverStop.setTimer,
	});
	return true;
}
