/**
 * What an import does with each row. Pure, so the rules and the counting are
 * tested without a database (import.ts reads the list and writes).
 *
 * The rules, in order, for every row of the file:
 * - a row without a usable address is invalid;
 * - an address that came earlier in the file is a repeat, counted as
 *   already on the list; when any of its rows says the reader left the old
 *   list, the address counts as left;
 * - a reader who left the old list (Substack's email_disabled: unsubscribed
 *   or bounced) is stored as unsubscribed and refused for the form
 *   (confirmRefusedAt) when the address is new, so the list never mails it,
 *   not even a confirmation email when somebody types the address into the
 *   form. A reader the list already has from an earlier Substack import is
 *   moved to the same state; a reader who joined on this site keeps the
 *   choice they made here;
 * - any other address the list has stays exactly as it is, so an import
 *   never brings back a reader who left;
 * - the rest are new readers: confirmed readers of the weekly, or, when the
 *   admin asked for confirmation emails for this run, pending readers whose
 *   email the tick sends;
 * - an address of the site's old waitlist is always pending: nobody
 *   confirmed it, so it joins only by the link of its confirmation email.
 */
import { DUPLICATE_KEY_CODE } from "@updatenight/db/duplicate-key";
import type {
	ImportMailChoice,
	SubscriberImportResult,
	SubscriberSource,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import { isValidAddress, normalizeAddress } from "./addresses.ts";
import type { SubscriberCsvRow } from "./import-csv.ts";

/** One row of an import: a file row, or a row of the site's old waitlist. */
export type ImportRow = SubscriberCsvRow & { sourceDetail?: string };

/** One address of the file, after its repeats were folded in. */
export interface PlannedAddress {
	createdAt?: Date;
	/** The old list had stopped sending to this reader. */
	disabled: boolean;
	email: string;
	sourceDetail?: string;
}

export interface ImportPlan {
	addresses: PlannedAddress[];
	invalid: number;
	/** Rows whose address came earlier in the file. */
	repeats: number;
	total: number;
}

/** The addresses of the rows, each once, and the rows that are not. */
export function planSubscriberImport(rows: readonly ImportRow[]): ImportPlan {
	const byEmail = new Map<string, PlannedAddress>();
	const plan: ImportPlan = {
		addresses: [],
		invalid: 0,
		repeats: 0,
		total: rows.length,
	};
	for (const row of rows) {
		const email = normalizeAddress(row.email);
		if (!isValidAddress(email)) {
			plan.invalid++;
			continue;
		}
		const seen = byEmail.get(email);
		if (seen) {
			plan.repeats++;
			seen.disabled = seen.disabled || row.disabled;
			continue;
		}
		const planned: PlannedAddress = { email, disabled: row.disabled };
		if (row.createdAt) {
			planned.createdAt = row.createdAt;
		}
		if (row.sourceDetail) {
			planned.sourceDetail = row.sourceDetail;
		}
		byEmail.set(email, planned);
		plan.addresses.push(planned);
	}
	return plan;
}

/** A reader the list already has, as an import sees them. */
export interface KnownReader {
	id: string;
	source: SubscriberSource;
	status: SubscriberStatus;
}

/** A reader an import writes. */
export interface ImportedSubscriberDoc {
	confirmedAt?: Date;
	/** Set for a reader who left the old list: the form never mails them. */
	confirmRefusedAt?: Date;
	daily: false;
	email: string;
	/** Set when the run asked for confirmation emails: the tick sends them. */
	importConfirmQueuedAt?: Date;
	importedCreatedAt?: Date;
	source: SubscriberSource;
	sourceDetail?: string;
	status: "active" | "pending" | "unsubscribed";
	unsubscribedAt?: Date;
	weekly: boolean;
}

/** What a run writes, with the counts it is planned to give. */
export interface ImportWrites {
	counts: SubscriberImportResult;
	/** New rows, one per address the list does not have. */
	inserts: ImportedSubscriberDoc[];
	/** Readers of an earlier Substack import who left that list since. */
	unsubscribeIds: string[];
}

export interface ImportOptions {
	dryRun: boolean;
	mail: ImportMailChoice;
	now: Date;
	source: SubscriberSource;
}

/** Statuses of a reader who may still get email. */
const RECEIVING: readonly SubscriberStatus[] = ["pending", "active"];

/**
 * The mail choice a run really has: the waitlist is always asked to
 * confirm, whatever the caller passed.
 */
export function importMailFor(
	source: SubscriberSource,
	asked: ImportMailChoice
): ImportMailChoice {
	return source === "waitlist" ? "confirm" : asked;
}

function newDoc(
	address: PlannedAddress,
	options: ImportOptions
): ImportedSubscriberDoc {
	const { mail, now, source } = options;
	const doc: ImportedSubscriberDoc = address.disabled
		? {
				email: address.email,
				status: "unsubscribed",
				weekly: false,
				daily: false,
				source,
				unsubscribedAt: now,
				confirmRefusedAt: now,
			}
		: {
				email: address.email,
				status: mail === "confirm" ? "pending" : "active",
				weekly: true,
				daily: false,
				source,
				...(mail === "confirm"
					? { importConfirmQueuedAt: now }
					: { confirmedAt: now }),
			};
	if (address.createdAt) {
		doc.importedCreatedAt = address.createdAt;
	}
	if (address.sourceDetail) {
		doc.sourceDetail = address.sourceDetail;
	}
	return doc;
}

/**
 * The writes of a run and its counts, given the readers the list already
 * has for the file's addresses (by stored address). A dry run shows these
 * counts and writes nothing.
 */
export function importWrites(
	plan: ImportPlan,
	known: ReadonlyMap<string, KnownReader>,
	asked: ImportOptions
): ImportWrites {
	const options: ImportOptions = {
		...asked,
		mail: importMailFor(asked.source, asked.mail),
	};
	const counts: SubscriberImportResult = {
		dryRun: options.dryRun,
		mail: options.mail,
		total: plan.total,
		added: 0,
		existing: plan.repeats,
		unsubscribed: 0,
		invalid: plan.invalid,
		confirmationsQueued: 0,
	};
	const writes: ImportWrites = { counts, inserts: [], unsubscribeIds: [] };
	for (const address of plan.addresses) {
		const reader = known.get(address.email);
		if (address.disabled) {
			counts.unsubscribed++;
			if (!reader) {
				writes.inserts.push(newDoc(address, options));
			} else if (
				reader.source === "substack" &&
				RECEIVING.includes(reader.status)
			) {
				writes.unsubscribeIds.push(reader.id);
			}
			continue;
		}
		if (reader) {
			counts.existing++;
			continue;
		}
		counts.added++;
		writes.inserts.push(newDoc(address, options));
	}
	if (options.mail === "confirm") {
		counts.confirmationsQueued = counts.added;
	}
	return writes;
}

/**
 * Which rows of an unordered bulk insert were written, by their index in
 * the batch. Every row is either written or has a write error; a duplicate
 * key error is an address that joined the list while the import ran. Any
 * other error is thrown again.
 */
export function insertOutcome(error: unknown, attempted: number): Set<number> {
	const written = new Set<number>();
	for (let index = 0; index < attempted; index++) {
		written.add(index);
	}
	if (error === null || error === undefined) {
		return written;
	}
	const raw = (error as { writeErrors?: unknown }).writeErrors;
	if (raw === undefined || raw === null) {
		throw error;
	}
	const writeErrors: unknown[] = Array.isArray(raw) ? raw : [raw];
	for (const item of writeErrors) {
		const { code, index } = (item ?? {}) as { code?: unknown; index?: unknown };
		if (code !== DUPLICATE_KEY_CODE || typeof index !== "number") {
			throw error;
		}
		written.delete(index);
	}
	return written;
}

/**
 * The counts after the write: a new address that another request added
 * meanwhile is already on the list, and gets no confirmation email from
 * this run.
 */
export function countsAfterWrite(
	writes: ImportWrites,
	written: ReadonlySet<number>
): SubscriberImportResult {
	const counts = { ...writes.counts };
	for (const [index, doc] of writes.inserts.entries()) {
		if (written.has(index) || doc.status === "unsubscribed") {
			continue;
		}
		counts.added--;
		counts.existing++;
		if (doc.status === "pending") {
			counts.confirmationsQueued--;
		}
	}
	return counts;
}
