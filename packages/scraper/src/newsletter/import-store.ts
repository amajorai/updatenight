/**
 * The reader list as an import reads and writes it: who is on it already,
 * the new rows, and earlier Substack readers who left that list since. The
 * database store is below; the tests pass one in memory, so the rules and
 * the privacy of an import are checked without a database.
 */
import { NewsletterSubscriber } from "@updatenight/db";
import type {
	SubscriberSource,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import {
	type ImportedSubscriberDoc,
	insertOutcome,
	type KnownReader,
} from "./import-rows.ts";

/** What a bulk insert did: the indexes written, and whether it stopped. */
export interface InsertResult {
	/** A write failed for another reason than an address already there. */
	failed: boolean;
	indexes: Set<number>;
}

export interface ImportStore {
	/** Writes the new readers; answers the indexes that were written. */
	insertNew(docs: readonly ImportedSubscriberDoc[]): Promise<InsertResult>;
	/** The readers the list has for these stored addresses. */
	knownReaders(emails: readonly string[]): Promise<Map<string, KnownReader>>;
	/**
	 * Moves readers of an earlier Substack import who left that list since
	 * to unsubscribed, refused for the form like an imported one.
	 */
	unsubscribeLeft(ids: readonly string[], now: Date): Promise<void>;
}

/** Rows per read and per bulk write: quick, and small enough to retry. */
const BATCH = 1000;

interface KnownRow {
	_id: unknown;
	email: string;
	source: SubscriberSource;
	status: SubscriberStatus;
}

export const mongoImportStore: ImportStore = {
	async knownReaders(emails) {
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
	},

	async insertNew(docs) {
		const indexes = new Set<number>();
		for (let start = 0; start < docs.length; start += BATCH) {
			const batch = docs.slice(start, start + BATCH);
			let failure: unknown = null;
			try {
				await NewsletterSubscriber.bulkWrite(
					batch.map((document) => ({ insertOne: { document } })),
					// Without the second option Mongoose leaves out a row that
					// breaks a rule of the model and says nothing, and the
					// import would count it as added.
					{ ordered: false, throwOnValidationError: true }
				);
			} catch (error) {
				failure = error;
			}
			let written: Set<number>;
			try {
				written = insertOutcome(failure, batch.length);
			} catch {
				// Not an address already there: stop, and say what surely
				// went in. The error itself is dropped (it can quote a row).
				return { failed: true, indexes };
			}
			for (const index of written) {
				indexes.add(start + index);
			}
		}
		return { failed: false, indexes };
	},

	async unsubscribeLeft(ids, now) {
		for (let start = 0; start < ids.length; start += BATCH) {
			// The filter holds the state, so a reader who changed in between
			// is left alone.
			await NewsletterSubscriber.updateMany(
				{
					_id: { $in: ids.slice(start, start + BATCH) },
					source: "substack",
					status: { $in: ["pending", "active"] },
				},
				{
					$set: {
						status: "unsubscribed",
						unsubscribedAt: now,
						confirmRefusedAt: now,
					},
				}
			);
		}
	},
};
