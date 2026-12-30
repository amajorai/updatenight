/**
 * The confirmation email of a pending reader, and how many of them one
 * address may get. Anybody can type any address into the form, so every
 * limit here holds whoever asks:
 * - one email per CONFIRM_REPEAT_MS,
 * - CONFIRM_MAX_PER_WINDOW emails in any CONFIRM_WINDOW_MS,
 * - none at all once the reader said no from such an email (the row has
 *   confirmRefusedAt and is no longer pending; reader-state.ts).
 *
 * One reader who is not pending can get it too, inside the same limits: an
 * active one with no account, when the account of that address asks while
 * its address is not verified (`again`). That email has its own words, which
 * say that the subscription stays as it is. Opening the link then links the
 * reader to that account (linkConfirmedReader in members.ts).
 *
 * Each limit is kept twice: on the reader row, for the address as typed,
 * and on the mailbox of the address (mailbox-limits.ts), because one inbox
 * has many spellings and each spelling is a row of its own.
 *
 * The place of an email is claimed in the row and in the mailbox before it
 * goes out, so requests at once send one email. Nothing here logs an
 * address or a token.
 */
import { NewsletterSubscriber } from "@updatenight/db";
import type { NewsletterTokenKeys } from "@updatenight/db/newsletter-tokens";
import type { NewsletterSettings } from "./config.ts";
import { sendConfirmation } from "./confirm-email.ts";
import {
	CONFIRM_MAX_PER_WINDOW,
	CONFIRM_REPEAT_MS,
	CONFIRM_WINDOW_MS,
	claimMailboxPlace,
	freeMailboxPlace,
} from "./mailbox-limits.ts";
import {
	type NewsletterProvider,
	ProviderAnswerLostError,
	ProviderRejectError,
} from "./provider.ts";
import type { ReaderRow } from "./reader-state.ts";

/** The place in `confirmSends` that only a full window fills. */
const LAST_PLACE = `confirmSends.${CONFIRM_MAX_PER_WINDOW - 1}`;

export interface ConfirmationServices {
	keys: NewsletterTokenKeys;
	provider: NewsletterProvider;
	settings: NewsletterSettings;
}

/** Who may get the email: a pending reader, or an active one no account has. */
const MAY_GET = {
	pending: { status: "pending" },
	again: { status: "active", userId: { $exists: false } },
} as const;

/**
 * Takes the place of one email in the row, or says no: the reader is not
 * one who may get it (any more), said no before, got an email a moment
 * ago, or the window is full.
 */
async function claimPlace(
	rowId: unknown,
	now: Date,
	who: keyof typeof MAY_GET
): Promise<boolean> {
	const windowStart = new Date(now.getTime() - CONFIRM_WINDOW_MS);
	// Emails older than the window stop counting. A request that loses the
	// race for this write finds them gone, which is the same result.
	await NewsletterSubscriber.updateOne(
		{ _id: rowId, confirmSends: { $lte: windowStart } },
		{ $pull: { confirmSends: { $lte: windowStart } } }
	);
	const claimed = await NewsletterSubscriber.updateOne(
		{
			_id: rowId,
			...MAY_GET[who],
			confirmRefusedAt: null,
			[LAST_PLACE]: { $exists: false },
			$or: [
				{ confirmSentAt: { $exists: false } },
				{ confirmSentAt: null },
				{
					confirmSentAt: { $lte: new Date(now.getTime() - CONFIRM_REPEAT_MS) },
				},
			],
		},
		{ $set: { confirmSentAt: now }, $push: { confirmSends: now } }
	);
	return claimed.modifiedCount > 0;
}

/** Gives a claimed place back: the email was not sent. */
async function freePlace(
	rowId: unknown,
	now: Date,
	previous: Date | null
): Promise<void> {
	await NewsletterSubscriber.updateOne(
		{ _id: rowId, confirmSentAt: now },
		{
			$pull: { confirmSends: now },
			...(previous
				? { $set: { confirmSentAt: previous } }
				: { $unset: { confirmSentAt: "" } }),
		}
	);
}

/**
 * Keeps the provider's id of a sent email on the row, for as many emails
 * as the window holds: a bounce or a spam report names the email by that
 * id, and a confirmation email has no delivery row to find the reader by
 * (provider-events.ts).
 */
async function keepProviderId(
	rowId: unknown,
	providerId: string
): Promise<void> {
	await NewsletterSubscriber.updateOne(
		{ _id: rowId },
		{
			$push: {
				confirmProviderIds: {
					$each: [providerId],
					$slice: -CONFIRM_MAX_PER_WINDOW,
				},
			},
		}
	);
}

/** Logs the kind of a failure only: its text can hold the address. */
export function logConfirmationFailure(error: unknown): void {
	const kind = error instanceof Error ? error.name : "unknown error";
	console.warn(`[newsletter] a confirmation email failed: ${kind}`);
}

/**
 * Sends the confirmation email of a pending reader, inside the limits per
 * address and per mailbox named at the top of this file. With `again` it
 * goes to an active reader no account is linked to instead. True when one
 * was sent. Throws when the provider could not take it now, also not on a
 * second try (sendConfirmation); both places are free again then. An email
 * the provider may have taken without saying so (ProviderAnswerLostError)
 * keeps both places and answers false: it counts as sent, and nothing
 * confirms that it was.
 */
export async function requestConfirmation(
	row: ReaderRow,
	services: ConfirmationServices,
	now: Date,
	options: { again?: boolean } = {}
): Promise<boolean> {
	const previous = row.confirmSentAt ?? null;
	const who = options.again ? "again" : "pending";
	if (!(await claimPlace(row._id, now, who))) {
		return false;
	}
	if (!(await claimMailboxPlace(row.email, now))) {
		// The mailbox said no under another spelling. Its own place was not
		// taken, so only the row's goes back.
		await freePlace(row._id, now, previous);
		return false;
	}
	let providerId: string;
	try {
		providerId = await sendConfirmation(services.provider, {
			connect: options.again === true,
			keys: services.keys,
			settings: services.settings,
			now,
			subscriberId: String(row._id),
			to: row.email,
		});
	} catch (error) {
		// The provider will never take this address: keep the place, so it is
		// not asked again at once. The answer stays the same as for a sent
		// email, so it says nothing about the address.
		if (error instanceof ProviderRejectError) {
			logConfirmationFailure(error);
			return false;
		}
		// The provider got the email and its answer was lost, so the email
		// may be on its way: it counts, in the row and in the mailbox. Giving
		// the places back would let a slow provider send more than the cap.
		if (error instanceof ProviderAnswerLostError) {
			logConfirmationFailure(error);
			return false;
		}
		// Not sent: free both places again, so the reader can ask once more.
		await Promise.all([
			freePlace(row._id, now, previous),
			freeMailboxPlace(row.email, now),
		]);
		throw error;
	}
	// After the email went: a failure of this write must not free a place.
	await keepProviderId(row._id, providerId);
	return true;
}
