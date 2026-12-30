import type { SubscriberPreferences } from "@updatenight/types/newsletter";
import type {
	MyNewsletterSaved,
	NewsletterFailure,
} from "@/src/lib/newsletter";
import { resubscribed } from "./subscription-status";

/**
 * The line under the Save button of the cadence switches. The rules live
 * here, away from the form, because the server answers a save in several
 * ways that look alike and mean different things:
 *
 * - With the reader's row: the save is stored, and `confirmationSent` is
 *   true only when a confirmation email really went out.
 * - Without a row and `confirmationSent` true: the account's address is not
 *   verified, so the server asked the owner of the address as the signup
 *   form does. The answer is the same whether or not an email went out (the
 *   address may belong to another account's reader, may have said no, or may
 *   be at its limit of confirmation emails), so the line must not promise
 *   one. A reader who gets the digest already gets an email too, and its
 *   link connects the digest when it is opened signed in (#282).
 * - Without a row and `confirmationSent` false: nothing was changed. That
 *   is an account without a verified address that asked for anything but
 *   the weekly digest, or a verified one whose address is on a row of
 *   another account.
 */
export interface SaveNote {
	/**
	 * True when the pick now stands (stored, or asked of the address owner).
	 * False when nothing was changed: the line reads as a problem, not as done.
	 */
	kept: boolean;
	text: string;
}

export interface SaveContext {
	/**
	 * Whether the address of the signed-in account is verified; null when the
	 * page does not know (a save by email link, or a session not loaded yet).
	 */
	addressVerified: boolean | null;
	/** The reader's row before the save; null when there was none to show. */
	before: SubscriberPreferences | null;
}

const SAVED = "Saved.";
const SAVED_AGAIN = "Saved. You are subscribed again.";
const CONFIRMATION_SENT =
	"We sent you a confirmation email. Open it to start getting the digest.";
const OWNER_ASKED =
	"Check your inbox, and open the link while you are signed in here. No email? Verify your account's email address to manage the digest.";
const VERIFY_FIRST =
	"Verify your account's email address first. Nothing was changed.";
const NOT_THIS_ACCOUNT =
	"Nothing was changed. To manage the digest for this address, use the email settings link at the bottom of a digest email.";
const NOTHING_CHANGED =
	"Nothing was changed. If your account's email address is not verified yet, verify it first.";

function unchangedText(addressVerified: boolean | null): string {
	if (addressVerified === false) {
		return VERIFY_FIRST;
	}
	return addressVerified ? NOT_THIS_ACCOUNT : NOTHING_CHANGED;
}

/** What a save that the server answered did, in words. */
export function saveNote(
	saved: MyNewsletterSaved,
	context: SaveContext
): SaveNote {
	if (!saved.preferences) {
		return saved.confirmationSent
			? { kept: true, text: OWNER_ASKED }
			: { kept: false, text: unchangedText(context.addressVerified) };
	}
	if (saved.confirmationSent) {
		return { kept: true, text: CONFIRMATION_SENT };
	}
	const again = resubscribed(
		context.before?.status ?? null,
		saved.preferences.status
	);
	return { kept: true, text: again ? SAVED_AGAIN : SAVED };
}

/** What a save that the server refused, or that never arrived, is called. */
export function saveFailureText(reason: NewsletterFailure): string {
	switch (reason) {
		case "plan":
			return "The daily digest comes with a paid plan.";
		case "signed-out":
			return "You are signed out. Sign in again to save.";
		case "rate-limited":
			return "Too many changes in a short time. Try again in about an hour.";
		case "unavailable":
			return "Email settings are not available right now. Try again in a few minutes.";
		default:
			return "That did not work. Please try again.";
	}
}
