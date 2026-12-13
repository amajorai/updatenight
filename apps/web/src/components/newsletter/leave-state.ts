import type {
	SubscriberPreferences,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import type { NewsletterResult, UnsubscribeState } from "@/src/lib/newsletter";
import { sendingStopped } from "./subscription-status";

/**
 * Where the unsubscribe page stands for one email link. The page tells two
 * readers apart, because leaving means something else for each:
 *
 * - A reader who confirmed the address unsubscribes. They can come back by
 *   the settings link of any email or by an account that has the address
 *   verified. The signup form sends nothing to an address that left.
 * - An address that is not confirmed says no to a confirmation email
 *   ("Never send to this address" in that email). The server keeps that no:
 *   the signup form is open to everybody, so it sends nothing to the
 *   address from then on. Only its owner turns it back on, by the settings
 *   link mailed to the address or by an account that has it verified.
 *
 * A reader who arrives already unsubscribed can be either, and the server
 * does not say which, so that step gets words that are true for both.
 */
export type LeaveStep =
	/** A confirmed reader before the button. */
	| "ask"
	/** An address that is not confirmed, before the button. */
	| "ask-unconfirmed"
	/** A confirmed reader unsubscribed with the button of this page. */
	| "left"
	/** An unconfirmed address said no with the button of this page. */
	| "refused"
	/** The link was already unsubscribed when the page opened. */
	| "left-before"
	/** We stopped sending ourselves (bounced, marked as spam); no request undoes it. */
	| "stopped"
	/** Nothing is stored for the link any more. */
	| "not-on-list";

export interface LeaveState {
	/** The masked address; "" when nothing is stored for the link any more. */
	email: string;
	/** What the settings said about the reader; null when they could not be read. */
	status: SubscriberStatus | null;
	step: LeaveStep;
}

function openingStep(
	state: UnsubscribeState,
	status: SubscriberStatus | null
): LeaveStep {
	if (!state.email) {
		return "not-on-list";
	}
	if (status && sendingStopped(status)) {
		return "stopped";
	}
	if (state.unsubscribed) {
		return "left-before";
	}
	return status === "pending" ? "ask-unconfirmed" : "ask";
}

/**
 * The step a page opens with, from the two things it reads: who the link is
 * for, and the reader's settings (for the status). When the settings cannot
 * be read the reader counts as confirmed, which shows the plain unsubscribe.
 */
export function leaveStateOf(
	state: UnsubscribeState,
	preferences: NewsletterResult<SubscriberPreferences>
): LeaveState {
	const status = preferences.ok ? preferences.data.status : null;
	return { email: state.email, status, step: openingStep(state, status) };
}

/** The step after the button of the page did its work. */
export function afterLeaving(state: LeaveState): LeaveState {
	if (state.step === "ask") {
		return { ...state, step: "left" };
	}
	if (state.step === "ask-unconfirmed") {
		return { ...state, step: "refused" };
	}
	return state;
}

/** How the page names the address in a sentence. */
export function addressLabel(email: string): string {
	return email || "this address";
}
