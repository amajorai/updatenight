/** Why an invitation cannot be shown to the member who opened its link. */
export type InvitationProblem =
	| "gone"
	| "other-account"
	| "unavailable"
	| "unverified";

export const INVITATION_PROBLEMS: Record<
	InvitationProblem,
	{ text: string; title: string }
> = {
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

/** Reads the error of better-auth's get-invitation call. */
export function invitationProblem(
	error: { code?: string; status?: number } | null | undefined
): InvitationProblem {
	if (error?.code === "YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION") {
		return "other-account";
	}
	if (error?.code === "EMAIL_VERIFICATION_REQUIRED_FOR_INVITATION") {
		return "unverified";
	}
	return error?.status === 400 ? "gone" : "unavailable";
}
