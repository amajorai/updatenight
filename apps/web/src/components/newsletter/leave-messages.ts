import { addressLabel, type LeaveState } from "./leave-state";
import { subscriptionNote } from "./subscription-status";

/**
 * The words of the unsubscribe page for each step (leave-state.ts). They
 * live here, away from the form, because what is true differs by reader:
 *
 * - After an unsubscribe the signup form works again: it asks the reader to
 *   confirm the address once more.
 * - After the no of an address that never confirmed the signup form sends
 *   nothing more, whoever fills it in. The ways back are the settings link
 *   that was mailed to the address (the link in the confirmation email
 *   opens this page, and it never expires) and an account that has the
 *   address verified. The page must say so, or a reader who said no by
 *   mistake waits for an email that never comes.
 */
export interface LeaveCopy {
	/**
	 * How to get the digest again, written around one link. Null when no
	 * request brings the address back.
	 */
	back: {
		after: string;
		before: string;
		link: string;
		/** Where the link goes: the reader's email settings, or the signup page. */
		to: "settings" | "signup";
	} | null;
	/** The button of a step that still asks; null once there is nothing to press. */
	button: { idle: string; working: string } | null;
	text: string;
	title: string;
}

const AT_ONCE = "This took effect at once.";
/** The button an address that never confirmed says no with, and the title above it. */
const NEVER_SEND = "Never send to this address";
/** The two things that are true after such a no, each written once. */
const FORM_STAYS_CLOSED =
	"The signup form will not bring this address back, because anybody can fill it in.";
const ACCOUNT_WAY_BACK =
	"An Update Night account that has this address verified can turn the digest on too.";

/**
 * The line of the confirm page under its signup field. A reader who said
 * no and then opens the confirmation link gets "not valid" (or "expired")
 * there, with a signup field that sends that address nothing, and the
 * server does not say which reader it is. The confirm page has no settings
 * link of its own, so the line sends the reader back to the unsubscribe
 * page, which has one, in the sentences that page says after a no.
 */
export const WAY_BACK_AFTER_NO = `Did you press "${NEVER_SEND}" before? ${FORM_STAYS_CLOSED} Go back to that page from the email (the link under the confirm button). It has a link to your email settings, where you can turn the weekly digest on. ${ACCOUNT_WAY_BACK}`;

export function leaveCopy(state: LeaveState): LeaveCopy {
	const who = addressLabel(state.email);
	switch (state.step) {
		case "ask":
			return {
				title: "Unsubscribe from the newsletter",
				text: `Stop every Update Night digest to ${who}, weekly and daily. This takes effect at once.`,
				button: { idle: "Unsubscribe", working: "Unsubscribing" },
				back: null,
			};
		case "ask-unconfirmed":
			return {
				title: NEVER_SEND,
				text: `Somebody entered ${who} in the Update Night signup form, and the address is not confirmed. Press the button and we will send nothing more to it, also when somebody enters it in the form again.`,
				button: { idle: NEVER_SEND, working: "Saving" },
				back: null,
			};
		case "left":
			return {
				title: "You are unsubscribed",
				text: `Update Night will not send the newsletter to ${who} again. ${AT_ONCE}`,
				button: null,
				back: {
					before: "Changed your mind, or want fewer emails instead?",
					link: "Open your email settings",
					after:
						"to come back or pick the weekly or daily digest. You can also subscribe again on the newsletter page and confirm the address once more.",
					to: "settings",
				},
			};
		case "refused":
			return {
				title: "We will not write to this address",
				text: `Update Night will send nothing more to ${who}, also when somebody enters it in the signup form again. ${AT_ONCE}`,
				button: null,
				back: {
					before: `Want the digest after all? ${FORM_STAYS_CLOSED}`,
					link: "Open your email settings",
					after: `and turn the weekly digest on. The link that brought you here keeps working, so you can also do this later from the email. ${ACCOUNT_WAY_BACK}`,
					to: "settings",
				},
			};
		case "left-before":
			return {
				title: "This address is unsubscribed",
				text: `Update Night sends nothing to ${who}.`,
				button: null,
				back: {
					before: "To get the digest again,",
					link: "open your email settings",
					after:
						"and turn a digest on. If this address was never confirmed, the signup form will not send it a new confirmation email, so use this link.",
					to: "settings",
				},
			};
		case "stopped":
			return {
				title: "We stopped sending to this address",
				text: `${state.status ? subscriptionNote({ status: state.status }) : ""} Nothing more goes to ${who}.`.trim(),
				button: null,
				back: null,
			};
		default:
			return {
				title: "Nothing is stored for this link",
				text: "Update Night no longer has an address for this link, so nothing will be sent to it.",
				button: null,
				back: {
					before: "To get the digest,",
					link: "subscribe on the newsletter page",
					after: "and confirm your address.",
					to: "signup",
				},
			};
	}
}
