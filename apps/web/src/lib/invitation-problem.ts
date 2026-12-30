/** Why the member who opened an invitation cannot see or accept it. */
export type InvitationProblem =
	| "full"
	| "gone"
	| "other-account"
	| "unavailable"
	| "unverified";

export const INVITATION_PROBLEMS: Record<
	InvitationProblem,
	{ text: string; title: string }
> = {
	full: {
		text: "Ask an owner of the publisher to make room, then open the link again.",
		title: "This team is full",
	},
	gone: {
		text: "It was used, taken back or has run out. Ask for a new one.",
		title: "This invitation is no longer open",
	},
	"other-account": {
		text: "Sign in with the email address the invitation was sent to, then open the link again.",
		title: "This invitation is for another account",
	},
	unavailable: {
		text: "Please try again in a few minutes.",
		title: "We could not load this invitation",
	},
	unverified: {
		text: "Confirm the email address of your account, then open the link again.",
		title: "Confirm your email address first",
	},
};

/** The code differs between reading an invitation and accepting it. */
const UNVERIFIED: ReadonlySet<string | undefined> = new Set([
	"EMAIL_VERIFICATION_REQUIRED_BEFORE_ACCEPTING_OR_REJECTING_INVITATION",
	"EMAIL_VERIFICATION_REQUIRED_FOR_INVITATION",
]);

/** Reads the error of better-auth's get-invitation or accept-invitation call. */
export function invitationProblem(
	error: { code?: string; status?: number } | null | undefined
): InvitationProblem {
	if (error?.code === "YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION") {
		return "other-account";
	}
	if (UNVERIFIED.has(error?.code)) {
		return "unverified";
	}
	if (error?.code === "ORGANIZATION_MEMBERSHIP_LIMIT_REACHED") {
		return "full";
	}
	return error?.status === 400 ? "gone" : "unavailable";
}
