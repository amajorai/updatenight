import { DAILY_DIGEST_SOLD } from "@updatenight/config/newsletter";
import { addressLabel, type LeaveState } from "./leave-state";
import { subscriptionNote } from "./subscription-status";

/**
 * The words of the unsubscribe page for each step (leave-state.ts). They
 * live here, away from the form, because what is true differs by reader:
 *
 * - After an unsubscribe the signup form sends nothing more to the address,
 *   whoever fills it in, as after the no of an address that never
 *   confirmed. The ways back are the settings link that was mailed to the
 *   address (the link in every email opens this page, and it never expires)
 *   and an account that has the address verified. The page must say so, or
 *   a reader who left by mistake waits for an email that never comes.
 * - The no of an address that never confirmed says the same, with the
 *   words of the confirmation email it came from.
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
/** Nothing names the daily digest while no plan sells it. */
const EVERY_CADENCE = DAILY_DIGEST_SOLD ? ", weekly and daily" : "";
const PICK_AGAIN = DAILY_DIGEST_SOLD
	? "pick the weekly or daily digest"
	: "pick what you get";
/** The button an address that never confirmed says no with, and the title above it. */
const NEVER_SEND = "Never send to this address";
/** The things that are true after any way of leaving, each written once. */
const FORM_STAYS_CLOSED =
	"The signup form will not bring this address back, because anybody can fill it in.";
const ACCOUNT_WAY_BACK =
	"An Update Night account that has this address verified can turn the digest on too.";
const LINK_KEEPS_WORKING =
	"The link that brought you here keeps working, so you can also do this later from the email.";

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
				text: `Stop every Update Night digest to ${who}${EVERY_CADENCE}. This takes effect at once.`,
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
					after: `to come back or ${PICK_AGAIN}. ${LINK_KEEPS_WORKING} ${FORM_STAYS_CLOSED} ${ACCOUNT_WAY_BACK}`,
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
					after: `and turn the weekly digest on. ${LINK_KEEPS_WORKING} ${ACCOUNT_WAY_BACK}`,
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
					after: `and turn a digest on. ${FORM_STAYS_CLOSED} ${ACCOUNT_WAY_BACK}`,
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
