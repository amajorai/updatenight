import { serverStop } from "@updatenight/config/server-stop";
import { indexNowKey } from "./indexnow.ts";

/**
 * Runs the IndexNow sweep (indexnow-sweep.ts) from inside the API server,
 * once an hour. It starts only while IndexNow is on. Two servers may do the
 * same run: an address sent twice does no harm.
 */

export const INDEXNOW_TICK_MS = 60 * 60 * 1000;
/** Wait after server start, so a deploy settles first. */
export const INDEXNOW_FIRST_TICK_MS = 5 * 60 * 1000;

type Env = Record<string, string | undefined>;

export interface IndexNowSchedulerDeps {
	log: (line: string) => void;
	run: () => Promise<number>;
	setTimer: (work: () => void, ms: number) => unknown;
}

export function startIndexNow({ log, run, setTimer }: IndexNowSchedulerDeps) {
	const tick = async () => {
		try {
			const sent = await run();
			if (sent > 0) {
				log(`${sent} new pages sent`);
			}
		} catch (error) {
			log(
				`failed, again in an hour: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	};
	const schedule = (ms: number) => {
		const handle = setTimer(() => {
			tick().finally(() => schedule(INDEXNOW_TICK_MS));
		}, ms);
		(handle as { unref?: () => void } | null)?.unref?.();
	};
	schedule(INDEXNOW_FIRST_TICK_MS);
	return { tick };
}

/** Returns whether the sweep started. */
export async function startIndexNowInServer(
	source: Env = process.env
): Promise<boolean> {
	if (!indexNowKey(source)) {
		return false;
	}
	const [
		{ connectedDb },
		{ scanStateStore, scanStore },
		{ pingIndexNow },
		{ entryPageUrls, newsPageUrls },
		{ sweepIndexNow },
		{ serverSiteUrl },
	] = await Promise.all([
		import("./connected-db.ts"),
		import("./event-webhooks/store.ts"),
		import("./indexnow.ts"),
		import("./indexnow-publish.ts"),
		import("./indexnow-sweep.ts"),
		import("@updatenight/env/site"),
	]);
	const siteUrl = serverSiteUrl();
	startIndexNow({
		log: (line) => console.info(`[indexnow] sweep: ${line}`),
		run: async () => {
			await connectedDb();
			return await serverStop.hold("indexnow sweep", () =>
				sweepIndexNow({
					now: () => new Date(),
					pageUrls: (kind, ids) =>
						kind === "entry"
							? entryPageUrls(ids, siteUrl)
							: newsPageUrls(ids, siteUrl),
					ping: (urls) => pingIndexNow(urls, { env: source, siteUrl }),
					store: { ...scanStore, ...scanStateStore("indexnow") },
				})
			);
		},
		setTimer: serverStop.setTimer,
	});
	return true;
}
