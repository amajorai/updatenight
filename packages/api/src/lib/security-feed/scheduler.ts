import { serverStop } from "@updatenight/config/server-stop";
import { type EnvSource, securityFeedConfig } from "./config.ts";

/**
 * The security feed in the API server. It looks every hour whether a run is
 * due; the database says when (every few hours) and which server does it.
 */
export const SECURITY_FEED_FIRST_TICK_MS = 3 * 60 * 1000;
export const SECURITY_FEED_TICK_MS = 60 * 60 * 1000;

export interface SecurityFeedSchedulerDeps {
	clearTimer: (timer: unknown) => void;
	log: (line: string) => void;
	run: () => Promise<unknown>;
	setTimer: (work: () => void, ms: number) => unknown;
}

export function startSecurityFeed(deps: SecurityFeedSchedulerDeps): {
	stop: () => void;
	tick: () => Promise<void>;
} {
	let timer: unknown = null;
	let stopped = false;
	const tick = async () => {
		try {
			await deps.run();
		} catch (error) {
			deps.log(
				`run failed: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	};
	const schedule = (ms: number) => {
		if (stopped) {
			return;
		}
		const handle = deps.setTimer(() => {
			tick().finally(() => schedule(SECURITY_FEED_TICK_MS));
		}, ms);
		// Never keep the process running just for this timer.
		(handle as { unref?: () => void } | null)?.unref?.();
		timer = handle;
	};
	schedule(SECURITY_FEED_FIRST_TICK_MS);
	return {
		stop: () => {
			stopped = true;
			deps.clearTimer(timer);
		},
		tick,
	};
}

/** Starts the feed when it is switched on. Says whether it did. */
export async function startSecurityFeedInServer(
	source: EnvSource = process.env
): Promise<boolean> {
	const config = securityFeedConfig(source);
	if (!config) {
		return false;
	}
	const { checkSecurityFeed } = await import("./job.ts");
	const log = (line: string) => console.info(`[security-feed] ${line}`);
	startSecurityFeed({
		clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
		log,
		run: () => checkSecurityFeed(config, log),
		setTimer: serverStop.setTimer,
	});
	return true;
}
