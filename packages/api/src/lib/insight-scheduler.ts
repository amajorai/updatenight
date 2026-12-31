import { serverStop } from "@updatenight/config/server-stop";

/**
 * Writes the daily counts of Insights (insight-rollup.ts) from inside the
 * API server: shortly after it starts, then every hour. A run without a new
 * finished day reads one record and ends.
 */

export const INSIGHT_TICK_MS = 60 * 60 * 1000;
/** Wait after server start, so a deploy settles first. */
export const INSIGHT_FIRST_TICK_MS = 5 * 60 * 1000;

export interface InsightSchedulerDeps {
	clearTimer: (timer: unknown) => void;
	log: (line: string) => void;
	run: () => Promise<{ days: number; people: number }>;
	setTimer: (work: () => void, ms: number) => unknown;
}

export function startInsightRollup(deps: InsightSchedulerDeps) {
	let timer: unknown = null;
	let stopped = false;
	const tick = async () => {
		try {
			const { days, people } = await deps.run();
			if (days > 0) {
				deps.log(`insights: ${days} days written, ${people} records`);
			}
		} catch (error) {
			deps.log(
				`insights: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	};
	const schedule = (ms: number) => {
		if (stopped) {
			return;
		}
		const handle = deps.setTimer(() => {
			tick().finally(() => schedule(INSIGHT_TICK_MS));
		}, ms);
		(handle as { unref?: () => void } | null)?.unref?.();
		timer = handle;
	};
	schedule(INSIGHT_FIRST_TICK_MS);
	return {
		stop: () => {
			stopped = true;
			deps.clearTimer(timer);
		},
		tick,
	};
}

export async function startInsightRollupInServer(): Promise<void> {
	const { rollUpInsights } = await import("./insight-rollup.ts");
	startInsightRollup({
		clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
		log: (line) => console.info(line),
		run: () => rollUpInsights(),
		setTimer: serverStop.setTimer,
	});
}
