/** What the sign-in form says when an account asks for a second step. */
export const TWO_STEP_WORDS =
	"This account uses two-step sign-in, which the app cannot do yet. Please use the website for now.";

/**
 * Whether the server took the password but still wants the second step. It
 * answers that as a success, without a session.
 */
export function needsSecondStep(answer: unknown): boolean {
	return (
		typeof answer === "object" &&
		answer !== null &&
		(answer as { twoFactorRedirect?: unknown }).twoFactorRedirect === true
	);
}
