import type { SubscriberStatus } from "@updatenight/types/newsletter";
import type { CadenceChoice, MyNewsletter } from "@/src/lib/newsletter";
import { effectiveCadences, sendingStopped } from "./subscription-status";

/**
 * The digest signup of a visitor who is signed in. The rules live here, away
 * from the field, so they can be tested without a browser:
 *
 * - The field starts with the address of the account, and stays editable.
 * - The account's own verified address signs up in one click through the
 *   member settings (PUT /me): the server makes it active at once, because
 *   the owner of the address already proved it. No confirmation email.
 * - The account's own address that is not verified goes through the member
 *   settings too: the server mails the confirmation email to it, also when
 *   it already gets the digest from a signup made signed out, and opening
 *   that link signed in links the reader to the account. The public form
 *   mails no reader who is active already, so it would leave such a member
 *   asked for their email with nothing to open.
 * - Any other address goes through the public form and gets the
 *   confirmation email, as it would signed out: being signed in proves
 *   nothing about another address.
 * - A member who already gets the digest sees that, with a way to manage it
 *   and to unsubscribe, instead of the field.
 */

/** Where the member manages the digest: the Email section of the account page. */
export const MANAGE_HREF = "/account#account-email";

export interface SignedInAccount {
	email: string;
	verified: boolean;
}

/** What the signup shows a signed-in member instead of, or as, the field. */
export type MemberDigestView =
	/** Not on the list, unsubscribed, or every digest off: the field, filled in. */
	| { kind: "form" }
	/** Gets at least one digest. */
	| { daily: boolean; forYou?: boolean; kind: "subscribed"; weekly: boolean }
	/** Waits for the owner of the address to open the confirmation email. */
	| { kind: "pending" }
	/** Mail to the address bounced or was marked as spam: nothing is sent. */
	| {
			kind: "stopped";
			status: Extract<SubscriberStatus, "bounced" | "complained">;
	  };

export function memberDigestView(
	me: MyNewsletter | null | undefined,
	accountVerified: boolean
): MemberDigestView {
	const preferences = me?.preferences;
	if (!preferences) {
		return { kind: "form" };
	}
	const { status } = preferences;
	if (status === "bounced" || status === "complained") {
		return { kind: "stopped", status };
	}
	// A verified owner confirms a pending address with the same one click,
	// so the field stays. Anybody else waits for the email.
	if (status === "pending") {
		return accountVerified ? { kind: "form" } : { kind: "pending" };
	}
	const cadences = effectiveCadences(preferences);
	if (
		status === "active" &&
		(cadences.weekly || cadences.daily || cadences.forYou)
	) {
		return { kind: "subscribed", ...cadences };
	}
	return { kind: "form" };
}

function sameAddress(a: string, b: string): boolean {
	return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * "account": the signup of the account's own address through the member
 * settings (one click when verified, else the confirmation email).
 * "form": the public signup with its confirmation email.
 */
export function signupRoute(
	typed: string,
	account: SignedInAccount | null
): "account" | "form" {
	if (!account) {
		return "form";
	}
	return sameAddress(typed, account.email) ? "account" : "form";
}

/**
 * What the one click asks for: the weekly digest, and the daily one kept as
 * it is stored when the plan still includes it, so signing up again never
 * turns the daily digest off.
 */
export function accountChoice(
	me: MyNewsletter | null | undefined
): CadenceChoice {
	const preferences = me?.preferences;
	const stored =
		preferences && !sendingStopped(preferences.status) && preferences.daily;
	return {
		weekly: true,
		daily: Boolean(stored) && me?.dailyAvailable === true,
	};
}

/** The line of a member who gets the digest. */
export function subscribedText(view: {
	daily: boolean;
	forYou?: boolean;
	weekly: boolean;
}): string {
	const names = [
		view.weekly ? "weekly" : null,
		view.daily ? "daily" : null,
		view.forYou ? "For You" : null,
	].filter((name) => name !== null);
	const last = names.pop() ?? "weekly";
	return names.length > 0
		? `You get the ${names.join(", ")} and ${last} digest`
		: `You get the ${last} digest`;
}
