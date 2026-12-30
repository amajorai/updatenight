import type { NewsletterFailure } from "@/src/lib/newsletter";

/**
 * What the signup field says after a signup. The server answers "ok" before
 * the confirmation email is handed over, and with the same words for every
 * address (a new one, a reader, one that said no, one at its limit of
 * confirmation emails), so the line asks the reader to look and never says
 * an email was sent.
 */
export const SUBSCRIBE_DONE =
	"Check your inbox to confirm. The digest starts once you open the link.";

/**
 * The hint under it, in three parts so the middle one can be a button that
 * brings the field back. The server sends one confirmation email per mailbox
 * in ten minutes, so a try before that gets the same "ok" and no email; the
 * hint names that wait.
 */
export const SUBSCRIBE_RETRY = {
	before: "No mail?",
	action: "Try again",
	after: "in about ten minutes.",
} as const;

/**
 * The lines of a signed-in member. Their own verified address joins at once,
 * so these may say so; an address that still needs its confirmation email
 * gets SUBSCRIBE_DONE like everybody else.
 */
export const MEMBER_JOINED = "You're in. The next digest comes to your inbox.";
export const MEMBER_LEFT = "You're unsubscribed. Sign up again here any time.";
/** Under the newsletter page's field while the member's own verified address is in it. */
export const MEMBER_HINT =
	"Your account email is filled in, so one click signs you up. Another address gets a link to confirm it first.";

/**
 * A member's own address signs up through their digest settings. When those
 * could not be read, nothing was asked for, and the field says so with a
 * button that tries again. It is about the member's own account, so it says
 * nothing about an address on the list.
 */
export const SETTINGS_UNREAD =
	"We could not read your digest settings, so nothing has changed.";

/** What a reader did with the signup field: asked for the email, or joined. */
export type SignupStep = "asked" | "joined";

/**
 * The card of a link that no longer works, after the reader used the field
 * in it. "asked" is the same for every address, so it promises no email.
 */
export const DEAD_LINK_AFTER: Record<
	SignupStep,
	{ text: string; title: string }
> = {
	asked: {
		title: "You asked for a new link",
		text: "The link you opened before no longer works. Use the one in the newest email you get from us.",
	},
	joined: {
		title: "You are subscribed",
		text: "You do not need the link you opened before.",
	},
};

/** What the reader is told when the signup did not go through. */
export function subscribeFailureText(reason: NewsletterFailure): string {
	switch (reason) {
		case "signed-out":
			return "You were signed out. Reload the page and try again.";
		case "invalid":
			return "That address does not look right. Check it and try again.";
		case "rate-limited":
			return "Too many tries from here. Try again in about an hour.";
		case "unsupported":
			return "This page did not send your address in a form we can read. Reload the page and try again.";
		case "unavailable":
			return "Signups are not working right now. Try again in a few minutes.";
		default:
			return "That didn't go through. Try again in a moment.";
	}
}
