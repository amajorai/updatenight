/**
 * The writes to a reader row that also change the mailbox of its address
 * (mailbox-limits.ts), in one place for the reader links, the member
 * settings and the admin:
 * - a pending reader who leaves closes the mailbox for every spelling,
 * - the owner of the address who turns a cadence on opens it again.
 *
 * The order is the same everywhere. The mailbox is closed before the row
 * changes and opened after it changed, so a server that stops between the
 * two writes leaves a mailbox closed that should be open, never one open
 * that its owner closed.
 */
import { NewsletterSubscriber } from "@updatenight/db";
import { refuseMailbox, reopenMailbox } from "./mailbox-limits.ts";
import {
	type CadenceUpdate,
	leaveUpdate,
	type ReaderRow,
} from "./reader-state.ts";

/** The statuses a reader can leave the list from. */
const LEAVABLE = ["pending", "active"] as const;

type LeavableStatus = (typeof LEAVABLE)[number];

/**
 * Takes a reader off every cadence at once. Answers the status the reader
 * left from, or null when nothing changed: no such reader, or one who gets
 * nothing already (unsubscribed, bounced, complained).
 */
export async function leaveList(
	readerId: unknown,
	now: Date
): Promise<LeavableStatus | null> {
	const row = await NewsletterSubscriber.findById(readerId)
		.select("email status")
		.lean<Pick<ReaderRow, "email" | "status"> | null>();
	if (!row) {
		return null;
	}
	if (row.status === "pending") {
		await refuseMailbox(row.email, now);
	}
	// One write per status the reader may be in: what is written differs
	// (leaveUpdate), and the filter keeps it to the status the row has now.
	for (const status of LEAVABLE) {
		const result = await NewsletterSubscriber.updateOne(
			{ _id: readerId, status },
			// For You is personal: a reader who comes back later turns it on
			// again themselves.
			{ $set: leaveUpdate(status, now), $unset: { forYou: "" } }
		);
		if (result.modifiedCount) {
			return status;
		}
	}
	return null;
}

/** What an admin's removal of a reader did. */
export type ReaderRemoval = "kept" | "missing" | "removed";

/**
 * Removes a reader for an admin, the way the reader's own unsubscribe does
 * (leaveList). A reader who never confirmed is removed because the owner
 * of the address did not want the email, so that no is kept: the form
 * cannot bring the address, or another spelling of its mailbox, back.
 * "kept" is a reader who gets nothing already.
 */
export async function removeReader(
	readerId: string,
	now: Date = new Date()
): Promise<ReaderRemoval> {
	if (await leaveList(readerId, now)) {
		return "removed";
	}
	const exists = await NewsletterSubscriber.exists({ _id: readerId });
	return exists ? "kept" : "missing";
}

/**
 * Writes a cadence change (cadenceUpdate in reader-state.ts) to the row it
 * was made for, with what it means for the mailbox. `filter` and `set` are
 * what the caller adds to the write (a member links the row to the
 * account). True when the row changed; false when the update says "no
 * change" or the row was no longer in the status that was read.
 */
export async function writeCadenceUpdate(
	row: ReaderRow,
	update: CadenceUpdate,
	options: {
		filter?: Record<string, unknown>;
		now: Date;
		set?: Record<string, unknown>;
	}
): Promise<boolean> {
	if (!update.set) {
		return false;
	}
	if (update.mailbox === "refuse") {
		await refuseMailbox(row.email, options.now);
	}
	const result = await NewsletterSubscriber.updateOne(
		{ _id: row._id, status: row.status, ...options.filter },
		{
			$set: { ...update.set, ...options.set },
			...(update.unset ? { $unset: update.unset } : {}),
		}
	);
	const changed = result.modifiedCount > 0;
	if (changed && update.mailbox === "reopen") {
		await reopenMailbox(row.email);
	}
	return changed;
}
