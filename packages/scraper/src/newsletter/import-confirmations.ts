/**
 * The confirmation emails of an import run whose admin asked for them. The
 * run stores each new reader as pending with importConfirmQueuedAt; each
 * tick sends a batch of them, at the send rate, through the same path and
 * the same per-address limits as a signup on the site
 * (confirmation-requests.ts). A reader leaves the queue once their email
 * was handed over or the limits said no; a provider that cannot take mail
 * now leaves the rest for the next tick.
 */
import { NewsletterSubscriber } from "@updatenight/db";
import { errorText } from "../error-text.ts";
import {
	type ConfirmationServices,
	requestConfirmation,
} from "./confirmation-requests.ts";
import { READER_FIELDS, type ReaderRow } from "./reader-state.ts";
import { sendIntervalMs } from "./send-rules.ts";

/** The most confirmation emails one tick sends: about 3 minutes at 1 a second. */
export const IMPORT_CONFIRM_BATCH = 180;

export interface ImportConfirmDeps {
	log: (line: string) => void;
	now: () => Date;
	services: ConfirmationServices;
	sleep: (ms: number) => Promise<void>;
	/** Whether the server stops: the rest then waits for the next tick. */
	stopping?: () => boolean;
}

/** Takes a reader out of the queue, whatever became of their email. */
async function dequeue(id: unknown): Promise<void> {
	await NewsletterSubscriber.updateOne(
		{ _id: id },
		{ $unset: { importConfirmQueuedAt: "" } }
	);
}

/**
 * Sends up to IMPORT_CONFIRM_BATCH queued confirmation emails, oldest
 * import first; answers how many were handed over. A reader who is no
 * longer pending (confirmed through another way, or unsubscribed) leaves
 * the queue without an email.
 */
export async function sendImportConfirmations(
	deps: ImportConfirmDeps
): Promise<number> {
	const rows = await NewsletterSubscriber.find({
		importConfirmQueuedAt: { $exists: true },
	})
		.sort({ importConfirmQueuedAt: 1, _id: 1 })
		.limit(IMPORT_CONFIRM_BATCH)
		.select(READER_FIELDS)
		.lean<ReaderRow[]>();
	const interval = sendIntervalMs(deps.services.settings.sendPerSecond);
	let sent = 0;
	for (const row of rows) {
		if (deps.stopping?.()) {
			break;
		}
		if (row.status !== "pending") {
			await dequeue(row._id);
			continue;
		}
		try {
			if (await requestConfirmation(row, deps.services, deps.now())) {
				sent++;
			}
		} catch (error) {
			// The provider cannot take mail now: the rest waits for the next tick.
			deps.log(
				`newsletter: import confirmations paused, ${errorText(error, 200)}`
			);
			break;
		}
		await dequeue(row._id);
		await deps.sleep(interval);
	}
	return sent;
}
