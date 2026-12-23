import type { TwoStepState } from "@updatenight/config/two-step";

/** The heading of the two-step page and of the gate of the admin pages. */
export const TWO_STEP_TITLE = "Two-step sign-in";

/** The line under that heading, by where the account stands. */
export function twoStepSubtitle(state?: TwoStepState): string {
	if (state === "confirm") {
		return "Confirm it is you to open the admin pages.";
	}
	if (state === "setup") {
		return "The admin pages need a second step. Set up an authenticator app, a passkey, or both.";
	}
	return "A second step keeps your account safe when somebody learns your password.";
}
