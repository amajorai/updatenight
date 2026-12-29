/**
 * How long the AI stages of the ingestion job (docs/ops/ingestion-job.md) may
 * run beside the server's automatic scrape. "all" also takes the server's
 * waiting feed and trending rows, and news rows have no guard against being
 * written twice, so the two never run at the same time: the job waits while a
 * scrape runs or is due soon, and stops before the next one.
 *
 * Prints the seconds on standard output; everything else goes to standard
 * error. Exits 1 when the scrape does not clear in time.
 */
import { setTimeout as sleep } from "node:timers/promises";
import { loadAutoSettings } from "../auto/config.ts";
import { errorMessage } from "../error-text.ts";

const MINUTE = 60;
/** The longest the AI stages run. */
export const MAX_SECONDS = 90 * MINUTE;
/** They start only with this much time before the next scrape. */
export const MIN_GAP_SECONDS = 20 * MINUTE;
/** They stop this long before the next scrape is due. */
export const STOP_BEFORE_SECONDS = 5 * MINUTE;
/** This much overdue and not running: the server's scheduler is not on. */
export const OVERDUE_SECONDS = 30 * MINUTE;
/** A run older than this was left "running" by a process that ended. */
const STALE_RUN_SECONDS = 3 * 60 * MINUTE;
const MAX_WAIT_SECONDS = 90 * MINUTE;

export interface LastScrape {
	createdAt: Date;
	status: string;
}

/** Seconds the AI stages may run from now, or null to wait. */
export function aiSeconds(
	last: LastScrape | null,
	intervalHours: number,
	now: Date
): number | null {
	if (!last) {
		return MAX_SECONDS;
	}
	const age = (now.getTime() - last.createdAt.getTime()) / 1000;
	if (last.status === "running" && age < STALE_RUN_SECONDS) {
		return null;
	}
	const due = intervalHours * 60 * MINUTE - age;
	if (due <= -OVERDUE_SECONDS) {
		return MAX_SECONDS;
	}
	if (due < MIN_GAP_SECONDS) {
		return null;
	}
	return Math.min(MAX_SECONDS, Math.floor(due - STOP_BEFORE_SECONDS));
}

export interface WindowDeps {
	intervalHours: number;
	lastScrape: () => Promise<LastScrape | null>;
	log: (line: string) => void;
	now: () => Date;
	sleep: (seconds: number) => Promise<void>;
}

export async function waitForWindow(deps: WindowDeps): Promise<number> {
	for (let waited = 0; waited <= MAX_WAIT_SECONDS; waited += MINUTE) {
		const seconds = aiSeconds(
			await deps.lastScrape(),
			deps.intervalHours,
			deps.now()
		);
		if (seconds !== null) {
			return seconds;
		}
		if (waited === 0) {
			deps.log("waiting: the server's automatic scrape runs or is due soon");
		}
		await deps.sleep(MINUTE);
	}
	throw new Error("the server's automatic scrape did not clear in 90 minutes");
}

async function main(): Promise<void> {
	const settings = loadAutoSettings();
	if (!settings.enabled) {
		console.log(MAX_SECONDS);
		return;
	}
	const { connectMongo, ScrapeJob } = await import("@updatenight/db");
	await connectMongo();
	const seconds = await waitForWindow({
		intervalHours: settings.intervalHours,
		lastScrape: async () =>
			await ScrapeJob.findOne({ sourceKind: "auto" })
				.sort({ createdAt: -1 })
				.select({ createdAt: 1, status: 1 })
				.lean<LastScrape>(),
		log: (line) => console.error(line),
		now: () => new Date(),
		sleep: (wait) => sleep(wait * 1000),
	});
	console.log(seconds);
}

if (import.meta.main) {
	main()
		.then(() => process.exit(0))
		.catch((error: unknown) => {
			console.error(errorMessage(error));
			process.exit(1);
		});
}
