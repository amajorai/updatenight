/**
 * Adds readers from an uploaded list (the Substack export) or from the old
 * "Get the digest" waitlist of the site, by the rules of import-rows.ts.
 * Only newsletter readers are written, never accounts. A dry run reads the
 * list and answers the counts a run would give, writing nothing. Running
 * an import twice adds nothing the second time.
 *
 * The rows live in memory only: nothing of an uploaded list is written to
 * a file, a log or an error message. A database failure is answered with
 * counts (SubscriberImportStoppedError), never with the driver's words,
 * which can quote an address.
 */
import { Waitlist } from "@updatenight/db";
import type {
	ImportMailChoice,
	SubscriberImportResult,
	SubscriberSource,
} from "@updatenight/types/newsletter";
import { MAX_IMPORT_ROWS, SubscriberImportError } from "./import-csv.ts";
import {
	countsAfterWrite,
	type ImportRow,
	importWrites,
	planSubscriberImport,
} from "./import-rows.ts";
import { type ImportStore, mongoImportStore } from "./import-store.ts";

export interface ImportRunOptions {
	dryRun?: boolean;
	mail?: ImportMailChoice;
	now?: Date;
	/** The reader list; the database by default, the tests pass one in memory. */
	store?: ImportStore;
}

/**
 * The import stopped at the database. The words hold counts only; the
 * driver's error is not kept, not even as the cause, because it can quote
 * an address and an error handler logs what it gets.
 */
export class SubscriberImportStoppedError extends Error {
	/** New readers known to be written before it stopped. */
	readonly written: number;

	constructor(written: number, planned: number) {
		super(
			`The import stopped at the database with ${written} of ${planned} new readers surely written. Run it again: what is written stays, and nobody is added twice`
		);
		this.name = "SubscriberImportStoppedError";
		this.written = written;
	}
}

/**
 * Imports the rows of an uploaded list, or (dryRun) answers what that
 * would do. With mail "confirm" the new readers are pending and the tick
 * sends each a confirmation email; otherwise nobody is mailed.
 */
export async function importSubscribers(
	rows: readonly ImportRow[],
	source: SubscriberSource,
	options: ImportRunOptions = {}
): Promise<SubscriberImportResult> {
	if (rows.length > MAX_IMPORT_ROWS) {
		throw new SubscriberImportError(
			`One import takes at most ${MAX_IMPORT_ROWS} rows`
		);
	}
	const store = options.store ?? mongoImportStore;
	const now = options.now ?? new Date();
	const plan = planSubscriberImport(rows);
	const known = await store
		.knownReaders(plan.addresses.map((address) => address.email))
		.catch(() => {
			throw new SubscriberImportStoppedError(0, plan.addresses.length);
		});
	const writes = importWrites(plan, known, {
		dryRun: options.dryRun === true,
		mail: options.mail ?? "none",
		now,
		source,
	});
	if (options.dryRun) {
		return writes.counts;
	}
	try {
		await store.unsubscribeLeft(writes.unsubscribeIds, now);
	} catch {
		throw new SubscriberImportStoppedError(0, writes.inserts.length);
	}
	const written = await store.insertNew(writes.inserts);
	if (written.failed) {
		throw new SubscriberImportStoppedError(
			written.indexes.size,
			writes.inserts.length
		);
	}
	return countsAfterWrite(writes, written.indexes);
}

interface WaitlistRow {
	createdAt?: Date | null;
	email: string;
	source?: string | null;
}

/** The longest form id kept from a waitlist row. */
const MAX_SOURCE_DETAIL = 60;

/** The rows of the site's old "Get the digest" waitlist. */
async function waitlistRows(): Promise<ImportRow[]> {
	const rows: ImportRow[] = [];
	const cursor = Waitlist.find({})
		.select("email source createdAt")
		.sort({ _id: 1 })
		.lean<WaitlistRow[]>()
		.cursor();
	for await (const found of cursor) {
		const row = found as WaitlistRow;
		const entry: ImportRow = { email: row.email, disabled: false };
		if (row.createdAt instanceof Date) {
			entry.createdAt = row.createdAt;
		}
		const detail = row.source?.trim().slice(0, MAX_SOURCE_DETAIL);
		if (detail) {
			entry.sourceDetail = detail;
		}
		rows.push(entry);
	}
	return rows;
}

/**
 * Adds every address of the site's old "Get the digest" waitlist, with the
 * day it was typed in and the form it came from. Safe to run again and
 * again: what is already on the list stays as it is.
 */
export async function importWaitlist(
	options: ImportRunOptions = {}
): Promise<SubscriberImportResult> {
	return importSubscribers(await waitlistRows(), "waitlist", options);
}
