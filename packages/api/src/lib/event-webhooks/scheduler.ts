import { serverStop } from "@updatenight/config/server-stop";
import {
	type EnvSource,
	EVENT_WEBHOOKS_ENV,
	EVENT_WEBHOOKS_KEY_ENV,
	eventWebhooksConfig,
	eventWebhooksSwitchOn,
} from "./config.ts";
import type { EventWebhookStats } from "./job.ts";

/**
 * Runs the event webhook job (job.ts) from inside the API server, about once
 * a minute. It starts only while event webhooks are switched on. Two servers
 * may do the same run: a delivery is written once and claimed before it is
 * sent.
 */

export const EVENT_WEBHOOKS_TICK_MS = 60 * 1000;
/** Wait after server start, so a deploy settles first. */
export const EVENT_WEBHOOKS_FIRST_TICK_MS = 60 * 1000;

export interface EventWebhooksSchedulerDeps {
	clearTimer: (timer: unknown) => void;
	log: (line: string) => void;
	run: () => Promise<EventWebhookStats>;
	setTimer: (work: () => void, ms: number) => unknown;
}

export function startEventWebhooks(deps: EventWebhooksSchedulerDeps) {
	let timer: unknown = null;
	let stopped = false;
	const tick = async () => {
		try {
			const { added, delivered, failed, turnedOff } = await deps.run();
			if (added + delivered + failed + turnedOff > 0) {
				deps.log(
					`${added} added, ${delivered} delivered, ${failed} failed, ${turnedOff} turned off`
				);
			}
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
			tick().finally(() => schedule(EVENT_WEBHOOKS_TICK_MS));
		}, ms);
		(handle as { unref?: () => void } | null)?.unref?.();
		timer = handle;
	};
	schedule(EVENT_WEBHOOKS_FIRST_TICK_MS);
	return {
		tick,
		stop: () => {
			stopped = true;
			deps.clearTimer(timer);
		},
	};
}

/** Returns whether the job started. */
export async function startEventWebhooksInServer(
	source: EnvSource = process.env
): Promise<boolean> {
	const log = (line: string) => console.info(`[event-webhooks] ${line}`);
	const config = eventWebhooksConfig(source);
	if (!config) {
		if (eventWebhooksSwitchOn(source)) {
			log(
				`${EVENT_WEBHOOKS_ENV} is on, but ${EVENT_WEBHOOKS_KEY_ENV} is missing or too short: event webhooks stay off`
			);
		}
		return false;
	}
	const [
		{ connectedDb },
		{ runEventWebhooks },
		{ deliverStore, scanStore },
		{ postWebhook },
	] = await Promise.all([
		import("../connected-db.ts"),
		import("./job.ts"),
		import("./store.ts"),
		import("@updatenight/scraper/webhook-post"),
	]);
	startEventWebhooks({
		clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
		log,
		run: async () => {
			await connectedDb();
			return await serverStop.hold("event webhooks", () =>
				runEventWebhooks({
					log,
					now: () => new Date(),
					post: (post) => postWebhook(post),
					scanStore,
					secretKey: config.secretKey,
					stopping: serverStop.stopping,
					store: deliverStore,
				})
			);
		},
		setTimer: serverStop.setTimer,
	});
	return true;
}
