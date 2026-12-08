/**
 * The limits on confirmation emails, and the same limits kept per mailbox.
 *
 * Anybody can type any address into the form, and one inbox has many
 * addresses ("name+1@gmail.com", "name+2@gmail.com", "n.ame@gmail.com").
 * Each of them is a reader row of its own, so limits kept only on the row
 * would give every spelling its own three emails and its own "never send to
 * this address". The mailbox document (NewsletterMailbox, one per
 * mailboxKey) holds them for all spellings together:
 * - one email per CONFIRM_REPEAT_MS,
 * - CONFIRM_MAX_PER_WINDOW emails in any CONFIRM_WINDOW_MS,
 * - none at all once the owner said no from such an email, until the owner
 *   says yes again (a link mailed to the address, or its verified account).
 *
 * Nothing here logs an address or a key.
 */
import { NewsletterMailbox } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { CONFIRM_TOKEN_DAYS } from "@updatenight/db/newsletter-tokens";
import { mailboxKey } from "./import-rows.ts";

/** At most one confirmation email per address and per mailbox in this time. */
export const CONFIRM_REPEAT_MS = 10 * 60 * 1000;
/** At most this many confirmation emails in CONFIRM_WINDOW_MS. */
export const CONFIRM_MAX_PER_WINDOW = 3;
/**
 * The window of the cap is as long as a confirmation link works, and is
 * made from that number so the two cannot drift apart: while an email
 * still counts against the cap, its link still confirms. With a shorter
 * link, three requests by anybody would leave a mailbox with no working
 * link and no new email for the rest of the window.
 */
export const CONFIRM_WINDOW_MS = CONFIRM_TOKEN_DAYS * 24 * 60 * 60 * 1000;

/** The place in `sends` that only a full window fills. */
const LAST_PLACE = `sends.${CONFIRM_MAX_PER_WINDOW - 1}`;

interface MailboxRow {
	refusedAt?: Date | null;
	sends?: Date[];
}

/**
 * Takes the place of one email in the mailbox of an address, or says no:
 * the owner said no, an email went to the mailbox a moment ago, or the
 * window is full. One write with the old state in its filter, so requests
 * at once for any spellings of the mailbox get one place between them.
 */
export async function claimMailboxPlace(
	email: string,
	now: Date
): Promise<boolean> {
	const key = mailboxKey(email);
	const windowStart = new Date(now.getTime() - CONFIRM_WINDOW_MS);
	// Emails older than the window stop counting. A request that loses the
	// race for this write finds them gone, which is the same result.
	await NewsletterMailbox.updateOne(
		{ _id: key, sends: { $lte: windowStart } },
		{ $pull: { sends: { $lte: windowStart } } }
	);
	try {
		const claimed = await NewsletterMailbox.updateOne(
			{
				_id: key,
				refusedAt: { $exists: false },
				[LAST_PLACE]: { $exists: false },
				sends: {
					$not: { $gt: new Date(now.getTime() - CONFIRM_REPEAT_MS) },
				},
			},
			{ $push: { sends: now } },
			{ upsert: true }
		);
		return claimed.modifiedCount > 0 || claimed.upsertedCount > 0;
	} catch (error) {
		// The mailbox has a document and the filter did not pick it, so the
		// write tried to make a second one: that is the "no".
		if (isDuplicateKeyError(error)) {
			return false;
		}
		throw error;
	}
}

/** Gives a claimed place back: the email was not sent. */
export async function freeMailboxPlace(
	email: string,
	now: Date
): Promise<void> {
	await NewsletterMailbox.updateOne(
		{ _id: mailboxKey(email) },
		{ $pull: { sends: now } }
	);
}

/**
 * Whether a confirmation email could go to the mailbox of an address right
 * now. Reads only: the place itself is taken by claimMailboxPlace. Used
 * before a reader row is made or turned back to pending, so a mailbox that
 * is refused, full or was mailed a moment ago does not collect rows.
 */
export async function mailboxOpen(email: string, now: Date): Promise<boolean> {
	const row = await NewsletterMailbox.findById(mailboxKey(email))
		.select("sends refusedAt")
		.lean<MailboxRow | null>();
	if (!row) {
		return true;
	}
	if (row.refusedAt) {
		return false;
	}
	const windowStart = now.getTime() - CONFIRM_WINDOW_MS;
	const lastAllowed = now.getTime() - CONFIRM_REPEAT_MS;
	const inWindow = (row.sends ?? []).filter(
		(sent) => sent.getTime() > windowStart
	);
	return (
		inWindow.length < CONFIRM_MAX_PER_WINDOW &&
		inWindow.every((sent) => sent.getTime() <= lastAllowed)
	);
}

/**
 * Keeps the no of a mailbox's owner: no spelling of it is asked to confirm
 * again. Written before the reader row changes, so a server that stops in
 * between leaves the mailbox closed, not open.
 */
export async function refuseMailbox(email: string, now: Date): Promise<void> {
	const filter = { _id: mailboxKey(email) };
	const refusal = { $set: { refusedAt: now } };
	try {
		await NewsletterMailbox.updateOne(filter, refusal, { upsert: true });
	} catch (error) {
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		// Another request made the document in the same moment: write to it.
		await NewsletterMailbox.updateOne(filter, refusal);
	}
}

/**
 * Takes the no of a mailbox back. Only for a caller who proved to own the
 * address: a link that was mailed to it, or its verified account. The
 * emails already sent keep counting.
 */
export async function reopenMailbox(email: string): Promise<void> {
	await NewsletterMailbox.updateOne(
		{ _id: mailboxKey(email), refusedAt: { $exists: true } },
		{ $unset: { refusedAt: "" } }
	);
}
