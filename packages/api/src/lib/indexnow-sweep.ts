import { ITEM_EVENTS } from "./event-webhooks/events.ts";
import {
	type ActiveWebhook,
	type ScanStore,
	scanForEvents,
} from "./event-webhooks/scan.ts";
import { INDEXNOW_MAX_URLS, type PingResult } from "./indexnow.ts";

/**
 * Tells IndexNow about everything published since the last run, whoever
 * published it. The admin routes ping at once (indexnow-publish.ts); the
 * import jobs run in other processes and never do, so this looks in the
 * database. It finds items the way the event webhooks do (scan.ts), with a
 * place of its own in time.
 */

type Kind = keyof typeof ITEM_EVENTS;

/** Asks for every event since ever: the sweep is the only listener. */
const EVERYTHING: ActiveWebhook = {
	createdAt: new Date(0),
	events: Object.values(ITEM_EVENTS),
	id: "indexnow",
};

export interface SweepDeps {
	now: () => Date;
	/** The public addresses of these items, without the unpublished ones. */
	pageUrls: (kind: Kind, ids: string[]) => Promise<string[]>;
	ping: (urls: string[]) => Promise<PingResult>;
	/** Finds the items, and keeps the sweep's own place. */
	store: Omit<ScanStore, "activeWebhooks" | "addDeliveries">;
}

/** An answer that means the addresses were taken: 200 or 202. */
function isTaken(result: PingResult): boolean {
	return "status" in result && result.status >= 200 && result.status < 300;
}

async function sendAll(
	urls: readonly string[],
	ping: SweepDeps["ping"]
): Promise<void> {
	for (let start = 0; start < urls.length; start += INDEXNOW_MAX_URLS) {
		const result = await ping(urls.slice(start, start + INDEXNOW_MAX_URLS));
		if (!isTaken(result)) {
			throw new Error(
				"status" in result ? `answered ${result.status}` : result.skipped
			);
		}
	}
}

/**
 * Answers how many addresses were sent. When IndexNow does not take them the
 * sweep fails and its place stays, so the next run sends them again.
 */
export async function sweepIndexNow({
	now,
	pageUrls,
	ping,
	store,
}: SweepDeps): Promise<number> {
	const urls = new Set<string>();
	await scanForEvents({
		now,
		store: {
			...store,
			activeWebhooks: () => Promise.resolve([EVERYTHING]),
			addDeliveries: async (rows) => {
				const before = urls.size;
				for (const kind of Object.keys(ITEM_EVENTS) as Kind[]) {
					const ids = rows
						.filter((row) => row.event === ITEM_EVENTS[kind])
						.map((row) => row.eventId.slice(ITEM_EVENTS[kind].length + 1));
					if (ids.length > 0) {
						for (const url of await pageUrls(kind, ids)) {
							urls.add(url);
						}
					}
				}
				return urls.size - before;
			},
			saveState: async (state) => {
				await sendAll([...urls], ping);
				await store.saveState(state);
			},
		},
	});
	return urls.size;
}
