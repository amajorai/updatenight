import {
	type DeliverDeps,
	type DeliverStats,
	deliverWaiting,
} from "./deliver.ts";
import { type ScanStore, scanForEvents } from "./scan.ts";

export interface EventWebhookStats extends DeliverStats {
	added: number;
}

export interface EventWebhookJobDeps extends DeliverDeps {
	log: (line: string) => void;
	scanStore: ScanStore;
}

/** One run: look for new items, then send what is due. */
export async function runEventWebhooks(
	deps: EventWebhookJobDeps
): Promise<EventWebhookStats> {
	let added = 0;
	try {
		added = await scanForEvents({ now: deps.now, store: deps.scanStore });
	} catch (error) {
		// Waiting deliveries still go out; the scan starts again from the same
		// place in the next run.
		deps.log(
			`scan failed: ${error instanceof Error ? error.message : String(error)}`
		);
	}
	return { added, ...(await deliverWaiting(deps)) };
}
