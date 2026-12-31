import { serverStop } from "@updatenight/config/server-stop";
import { type ProDiscordConfig, proDiscordConfig } from "./config.ts";
import { createDiscordGroup } from "./discord.ts";
import { type JobDeps, runDueSeats } from "./job.ts";
import { readSubscription, seatStore } from "./store.ts";

/**
 * Runs the job of the private Discord group inside the API server: every
 * minute it works on the places that are due. A place is due when somebody
 * just signed in to Discord, when a plan event came in (billing webhook),
 * when a try has to be repeated, and every six hours in any case, so a
 * missed event is made up for. Two servers never work on the same place.
 */

const TICK_MS = 60 * 1000;

const LOG = (line: string) => console.info(`[pro-discord] ${line}`);

export function liveJobDeps(config: ProDiscordConfig): JobDeps {
	return {
		config,
		group: createDiscordGroup(config),
		log: LOG,
		now: () => new Date(),
		stopping: serverStop.stopping,
		store: seatStore,
		subscription: readSubscription,
	};
}

export interface ProDiscordTicker {
	clearTimer: (timer: unknown) => void;
	log: (line: string) => void;
	run: () => Promise<unknown>;
	setTimer: (work: () => void, ms: number) => unknown;
}

export function startProDiscord(deps: ProDiscordTicker) {
	let timer: unknown = null;
	let stopped = false;
	const tick = async () => {
		try {
			await deps.run();
		} catch (error) {
			deps.log(error instanceof Error ? error.message : String(error));
		}
	};
	const schedule = () => {
		if (stopped) {
			return;
		}
		const handle = deps.setTimer(() => {
			tick().finally(schedule);
		}, TICK_MS);
		(handle as { unref?: () => void } | null)?.unref?.();
		timer = handle;
	};
	schedule();
	return {
		stop: () => {
			stopped = true;
			deps.clearTimer(timer);
		},
		tick,
	};
}

export async function startProDiscordInServer(
	source: Record<string, string | undefined> = process.env
): Promise<void> {
	const config = proDiscordConfig(source);
	if (!config) {
		return;
	}
	const { connectedDb } = await import("../connected-db.ts");
	const jobDeps = liveJobDeps(config);
	startProDiscord({
		clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
		log: LOG,
		run: async () => {
			await connectedDb();
			return await serverStop.hold("Discord places", () =>
				runDueSeats(jobDeps)
			);
		},
		setTimer: serverStop.setTimer,
	});
}

/** The accounts a billing event names, wherever Polar puts them. */
export function accountsOfBillingEvent(body: string): string[] {
	let data: unknown;
	try {
		data = (JSON.parse(body) as { data?: unknown } | null)?.data;
	} catch {
		return [];
	}
	const event = data as {
		customer?: { external_id?: unknown } | null;
		customer_external_id?: unknown;
		metadata?: { userId?: unknown } | null;
	} | null;
	const ids = [
		event?.customer?.external_id,
		event?.customer_external_id,
		event?.metadata?.userId,
	].filter((id): id is string => typeof id === "string" && id !== "");
	return [...new Set(ids)];
}

/**
 * After a verified billing event: the job looks at that member's place on
 * its next run and reads the plan itself, so the event only says who. It
 * never fails the webhook; the regular recheck makes up for a miss.
 */
export async function noteBillingEvent(
	body: string,
	deps: {
		markDue: (userId: string, now: Date) => Promise<void>;
		on: () => boolean;
	} = {
		markDue: seatStore.markDue,
		on: () => proDiscordConfig() !== null,
	}
): Promise<void> {
	if (!deps.on()) {
		return;
	}
	try {
		for (const userId of accountsOfBillingEvent(body)) {
			await deps.markDue(userId, new Date());
		}
	} catch (error) {
		console.error(
			"[pro-discord] billing event not noted:",
			error instanceof Error ? error.message : String(error)
		);
	}
}
