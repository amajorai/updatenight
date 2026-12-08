/**
 * Adds readers from an uploaded list (the Substack export) or from the old
 * "Get the digest" waitlist of the site, by the rules of import-rows.ts.
 * Only newsletter readers are written, never accounts. A dry run reads the
 * list and answers the counts a run would give, writing nothing. Running
 * an import twice adds nothing the second time.
 */
import { NewsletterSubscriber, Waitlist } from "@updatenight/db";
import type {
	ImportMailChoice,
	SubscriberImportResult,
	SubscriberSource,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import { MAX_IMPORT_ROWS, SubscriberImportError } from "./import-csv.ts";
import {
	countsAfterWrite,
	type ImportedSubscriberDoc,
	type ImportRow,
	importWrites,
	insertOutcome,
	type KnownReader,
	planSubscriberImport,
} from "./import-rows.ts";

/** Rows per read and per bulk write: quick, and small enough to retry. */
const BATCH = 1000;

export interface ImportRunOptions {
	dryRun?: boolean;
	mail?: ImportMailChoice;
	now?: Date;
}

interface KnownRow {
	_id: unknown;
	email: string;
	source: SubscriberSource;
	status: SubscriberStatus;
}

/** The readers the list has for these stored addresses. */
async function knownReaders(
	emails: readonly string[]
): Promise<Map<string, KnownReader>> {
	const known = new Map<string, KnownReader>();
	for (let start = 0; start < emails.length; start += BATCH) {
		const rows = await NewsletterSubscriber.find({
			email: { $in: emails.slice(start, start + BATCH) },
		})
			.select("email source status")
			.lean<KnownRow[]>();
		for (const row of rows) {
			known.set(row.email, {
				id: String(row._id),
				source: row.source,
				status: row.status,
			});
		}
	}
	return known;
}

/** Writes the new readers in batches; answers the indexes that were written. */
async function insertNew(
	docs: readonly ImportedSubscriberDoc[]
): Promise<Set<number>> {
	const written = new Set<number>();
	for (let start = 0; start < docs.length; start += BATCH) {
		const batch = docs.slice(start, start + BATCH);
		let failure: unknown = null;
		try {
			await NewsletterSubscriber.bulkWrite(
				batch.map((document) => ({ insertOne: { document } })),
				{ ordered: false }
			);
		} catch (error) {
			failure = error;
		}
		for (const index of insertOutcome(failure, batch.length)) {
			written.add(start + index);
		}
	}
	return written;
}

/**
 * Moves readers of an earlier Substack import who left that list since to
 * unsubscribed. The filter holds the state, so a reader who changed in
 * between is left alone.
 */
async function unsubscribeLeft(
	ids: readonly string[],
	now: Date
): Promise<void> {
	for (let start = 0; start < ids.length; start += BATCH) {
		await NewsletterSubscriber.updateMany(
			{
				_id: { $in: ids.slice(start, start + BATCH) },
				source: "substack",
				status: { $in: ["pending", "active"] },
			},
			{ $set: { status: "unsubscribed", unsubscribedAt: now } }
		);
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
	const now = options.now ?? new Date();
	const plan = planSubscriberImport(rows);
	const known = await knownReaders(
		plan.addresses.map((address) => address.email)
	);
	const writes = importWrites(plan, known, {
		dryRun: options.dryRun === true,
		mail: options.mail ?? "none",
		now,
		source,
	});
	if (options.dryRun) {
		return writes.counts;
	}
	await unsubscribeLeft(writes.unsubscribeIds, now);
	return countsAfterWrite(writes, await insertNew(writes.inserts));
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
