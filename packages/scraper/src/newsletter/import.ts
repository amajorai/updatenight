/**
 * Adds readers from an uploaded list (the Substack export) or from the old
 * "Get the digest" waitlist of the site. Only new addresses are added: a
 * known address stays exactly as it is, so a reader who unsubscribed is
 * never brought back by an import. Running an import twice adds nothing
 * the second time.
 */
import { NewsletterSubscriber, Waitlist } from "@updatenight/db";
import type {
	SubscriberImportResult,
	SubscriberSource,
} from "@updatenight/types/newsletter";
import {
	MAX_IMPORT_ROWS,
	type SubscriberCsvRow,
	SubscriberImportError,
} from "./import-csv.ts";
import {
	type ImportedSubscriberDoc,
	importResult,
	insertOutcome,
	planSubscriberImport,
} from "./import-rows.ts";

/** Rows per bulk write: large enough to be quick, small enough to retry. */
const INSERT_BATCH = 1000;

/** Writes the new readers in batches; known addresses count as existing. */
async function insertNew(
	docs: readonly ImportedSubscriberDoc[]
): Promise<{ existing: number; inserted: number }> {
	const total = { existing: 0, inserted: 0 };
	for (let start = 0; start < docs.length; start += INSERT_BATCH) {
		const batch = docs.slice(start, start + INSERT_BATCH);
		let failure: unknown = null;
		try {
			await NewsletterSubscriber.bulkWrite(
				batch.map((document) => ({ insertOne: { document } })),
				{ ordered: false }
			);
		} catch (error) {
			failure = error;
		}
		const outcome = insertOutcome(failure, batch.length);
		total.existing += outcome.existing;
		total.inserted += outcome.inserted;
	}
	return total;
}

/**
 * Adds every valid, unknown address of `rows` as an active reader of the
 * weekly digest, confirmed now (the old list confirmed them), with the join
 * date of the file. Rows of readers that left the old list are skipped.
 */
export async function importSubscribers(
	rows: readonly SubscriberCsvRow[],
	source: SubscriberSource,
	now: Date = new Date()
): Promise<SubscriberImportResult> {
	if (rows.length > MAX_IMPORT_ROWS) {
		throw new SubscriberImportError(
			`One import takes at most ${MAX_IMPORT_ROWS} rows`
		);
	}
	const plan = planSubscriberImport(rows, source, now);
	return importResult(plan, await insertNew(plan.docs));
}

interface WaitlistRow {
	createdAt?: Date | null;
	email: string;
	source?: string | null;
}

/** The longest form id kept from a waitlist row. */
const MAX_SOURCE_DETAIL = 60;

/**
 * Adds every address of the site's old "Get the digest" waitlist, with the
 * day it was typed in and the form it came from. Safe to run again and
 * again: what is already on the list stays as it is.
 */
export async function importWaitlist(
	now: Date = new Date()
): Promise<SubscriberImportResult> {
	const rows: (SubscriberCsvRow & { sourceDetail?: string })[] = [];
	const cursor = Waitlist.find({})
		.select("email source createdAt")
		.sort({ _id: 1 })
		.lean<WaitlistRow[]>()
		.cursor();
	for await (const found of cursor) {
		const row = found as WaitlistRow;
		const entry: SubscriberCsvRow & { sourceDetail?: string } = {
			email: row.email,
			disabled: false,
		};
		if (row.createdAt instanceof Date) {
			entry.createdAt = row.createdAt;
		}
		const detail = row.source?.trim().slice(0, MAX_SOURCE_DETAIL);
		if (detail) {
			entry.sourceDetail = detail;
		}
		rows.push(entry);
	}
	const plan = planSubscriberImport(rows, "waitlist", now);
	return importResult(plan, await insertNew(plan.docs));
}
