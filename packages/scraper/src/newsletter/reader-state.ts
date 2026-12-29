/**
 * What the reader functions share: the masked address, the answer of a
 * preferences request, the status changes a reader may make, and whether an
 * account's plan includes the daily digest right now.
 *
 * Status rules, in one place:
 * - "pending" becomes "active" only through the confirmation link (or a
 *   member whose account address is verified).
 * - "unsubscribed" may come back: through a new confirmation, or by turning
 *   a cadence on again with a manage link that was mailed to the address.
 * - A pending reader who says no never confirmed, so the address may be
 *   somebody's who did not ask. That no is kept (confirmRefusedAt): the
 *   form and other accounts send it nothing more, and only the owner of
 *   the address (the mailed link, or its verified account) undoes it. The
 *   no also closes the mailbox for every other spelling of the address
 *   (mailbox-limits.ts); reader-writes.ts writes both together.
 * - "bounced" and "complained" never come back from a request. The provider
 *   said the address does not take our mail, or the reader said it is spam.
 */
import {
	type SubscriptionAccess,
	tierOfSubscription,
} from "@updatenight/config/subscription";
import { Subscription } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type {
	SubscriberPreferences,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import { dailyIncluded } from "./recipients.ts";

const MASK = "***";

/** The fields of a reader row the reader functions read. */
export interface ReaderRow {
	_id: unknown;
	confirmRefusedAt?: Date | null;
	confirmSentAt?: Date | null;
	daily?: boolean;
	email: string;
	forYou?: boolean;
	status: SubscriberStatus;
	userId?: unknown;
	weekly?: boolean;
}

export const READER_FIELDS =
	"email status weekly daily forYou userId confirmSentAt confirmRefusedAt" as const;

/** Statuses that a request can never undo. */
export const FINAL_STATUSES: readonly SubscriberStatus[] = [
	"bounced",
	"complained",
];

export function isFinal(status: SubscriberStatus): boolean {
	return FINAL_STATUSES.includes(status);
}

/** "jane@example.com" becomes "j***@example.com". */
export function maskAddress(email: string): string {
	const at = email.lastIndexOf("@");
	if (at <= 0) {
		return MASK;
	}
	return `${email.slice(0, 1)}${MASK}${email.slice(at)}`;
}

/**
 * Whether the plan of an account includes the daily digest right now. An
 * account id that is not an id, no subscription, an ended one or a plan
 * name this code does not know all give false.
 */
export async function accountIncludesDaily(
	userId: unknown,
	now: Date
): Promise<boolean> {
	const id = userId == null ? "" : String(userId);
	if (!isObjectId(id)) {
		return false;
	}
	const subscription = await Subscription.findOne({ userId: id })
		.select("tier status currentPeriodEnd expiresAt")
		.lean<SubscriptionAccess | null>();
	return dailyIncluded(tierOfSubscription(subscription, now.getTime()));
}

/**
 * The answer of a preferences request for one reader row. For You is named
 * only when it is offered to the reader (offersForYou in readers.ts).
 */
export function preferencesOf(
	row: ReaderRow,
	dailyAvailable: boolean,
	forYouOffered = false
): SubscriberPreferences {
	return {
		email: maskAddress(row.email),
		status: row.status,
		weekly: row.weekly === true,
		daily: row.daily === true,
		dailyAvailable,
		...(forYouOffered ? { forYou: row.forYou === true } : {}),
	};
}

/**
 * What leaving the list writes to a reader who is active or pending. A
 * pending reader never confirmed, so their no is kept as a refusal.
 */
export function leaveUpdate(
	status: "active" | "pending",
	now: Date
): Record<string, unknown> {
	return {
		status: "unsubscribed",
		unsubscribedAt: now,
		...(status === "pending" ? { confirmRefusedAt: now } : {}),
	};
}

export interface CadenceChange {
	daily: boolean;
	/** Left out by a request that does not know the For You edition. */
	forYou?: boolean;
	weekly: boolean;
}

export interface CadenceUpdate {
	/**
	 * What the change means for the mailbox of the address: a pending reader
	 * who leaves closes it ("refuse"), the owner who turns a cadence on
	 * opens it again ("reopen").
	 */
	mailbox: "refuse" | "reopen" | null;
	/** The fields to set, or null when the row must stay as it is. */
	set: Record<string, unknown> | null;
	unset: Record<string, ""> | null;
}

const NO_CHANGE: CadenceUpdate = { mailbox: null, set: null, unset: null };

/**
 * Whether the reader has For You on after a change. Only a request that
 * names it while it is offered turns it on. A request that does not name it
 * keeps it for a reader who still gets another edition, and takes it off
 * with everything else.
 */
function forYouAfter(
	row: ReaderRow,
	change: CadenceChange,
	options: { offered: boolean; others: boolean }
): boolean {
	if (options.offered && change.forYou !== undefined) {
		return change.forYou;
	}
	const onList = row.status === "active" || row.status === "pending";
	return row.forYou === true && onList && options.others;
}

/**
 * What turning the cadences of a reader on or off writes. The daily digest
 * can only be turned on while the plan includes it; asking for it without
 * one leaves it off. For You follows forYouAfter. All off is an unsubscribe.
 * A cadence turned on makes a pending or unsubscribed reader active when `mayActivate` (the caller
 * proved the reader owns the address: a link mailed to it, or a verified
 * account address). Without that proof a pending reader stays pending (the
 * reader must confirm first) and an unsubscribed one stays as they are: an
 * address that left is not mailed again, not even a confirmation email.
 */
export function cadenceUpdate(
	row: ReaderRow,
	change: CadenceChange,
	options: {
		dailyAvailable: boolean;
		forYouOffered?: boolean;
		mayActivate: boolean;
		now: Date;
	}
): CadenceUpdate {
	if (isFinal(row.status)) {
		return { ...NO_CHANGE };
	}
	const weekly = change.weekly;
	const daily = change.daily && options.dailyAvailable;
	const forYou = forYouAfter(row, change, {
		offered: options.forYouOffered === true,
		others: weekly || daily,
	});
	const set: Record<string, unknown> = {
		weekly,
		daily,
		...(forYou === (row.forYou === true) ? {} : { forYou }),
	};
	if (!(weekly || daily || forYou)) {
		if (row.status === "active" || row.status === "pending") {
			Object.assign(set, leaveUpdate(row.status, options.now));
		}
		return {
			mailbox: row.status === "pending" ? "refuse" : null,
			set,
			unset: null,
		};
	}
	if (row.status === "unsubscribed" || row.status === "pending") {
		if (options.mayActivate) {
			set.status = "active";
			set.confirmedAt = options.now;
			return {
				mailbox: "reopen",
				set,
				unset: {
					unsubscribedAt: "",
					unsubscribedIssueId: "",
					confirmRefusedAt: "",
				},
			};
		}
		if (row.status === "unsubscribed") {
			return { ...NO_CHANGE };
		}
	}
	return { mailbox: null, set, unset: null };
}
