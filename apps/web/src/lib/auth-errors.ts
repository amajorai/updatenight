// What the auth server says when a sign-in, a sign-up or a connected sign-in
// method fails, in words for the person who tried. One address is one
// account: GitHub or Google joins the account that has its address, and
// that only when the provider has verified the address
// (packages/auth/src/account-linking.ts).

import {
	SOCIAL_LINK_EMAIL_UNVERIFIED,
	SOCIAL_SIGNUP_EMAIL_UNVERIFIED,
} from "@updatenight/auth/account-linking";
import {
	SOCIAL_PROVIDER_IDS,
	type SocialProviderId,
} from "@updatenight/auth/social-providers";
import { CAPTCHA_WORDS } from "./turnstile";

/** The names of the sign-in services, as people know them. */
export const PROVIDER_NAMES: Record<SocialProviderId, string> = {
	github: "GitHub",
	google: "Google",
};

/** The query parameter that says which service a failed sign-in went through. */
export const PROVIDER_PARAM = "via";

const UNNAMED_PROVIDER = "the sign-in service";

/** The name for a `?via`; a value that is no known service gets neutral words. */
export function providerName(via: string | null | undefined): string {
	const known = SOCIAL_PROVIDER_IDS.find((id) => id === via);
	return known ? PROVIDER_NAMES[known] : UNNAMED_PROVIDER;
}

const TOOK_TOO_LONG =
	"The sign-in took too long or was started in another tab. Try again.";

/** The ?error better-auth sends back to the page a provider sign-in started from. */
const REDIRECT_ERRORS = new Map<string, (provider: string) => string>([
	[
		"account_not_linked",
		(provider) =>
			`An account with this email address already exists, and ${provider} has not confirmed that the address is yours, so the two were not joined. Confirm the address at ${provider} and try again, or sign in with your password.`,
	],
	[
		SOCIAL_SIGNUP_EMAIL_UNVERIFIED,
		(provider) =>
			`The email address of that account is not confirmed at ${provider}. Confirm it there, then try again.`,
	],
	[
		SOCIAL_LINK_EMAIL_UNVERIFIED,
		(provider) =>
			`The email address of that account is not confirmed at ${provider}. Confirm it there, then connect it again.`,
	],
	[
		"email_does_not_match",
		(provider) =>
			`That account at ${provider} uses a different email address. Only one with the email address of this account can be connected.`,
	],
	[
		"account_already_linked_to_different_user",
		(provider) =>
			`That account at ${provider} already signs in to another Update Night account.`,
	],
	[
		"unable_to_link_account",
		() => "The sign-in method could not be connected. Try again in a moment.",
	],
	[
		"email_not_found",
		(provider) =>
			`${provider} did not share an email address, so there is no account to sign in to. Allow access to your email address and try again.`,
	],
	// The emailed verification link (src/lib/verification-link.ts).
	[
		"TOKEN_EXPIRED",
		() => "That link has expired. Send a new one from your account page.",
	],
	[
		"INVALID_TOKEN",
		() => "That link does not work any more. Ask for a new one.",
	],
	[
		"INVALID_USER",
		() =>
			"That link is for another account. Sign out, then open the link again.",
	],
	["access_denied", () => "The sign-in was cancelled. Nothing was changed."],
	["state_mismatch", () => TOOK_TOO_LONG],
	["state_not_found", () => TOOK_TOO_LONG],
	["please_restart_the_process", () => TOOK_TOO_LONG],
]);

const FALLBACK = "The sign-in did not finish. Try again in a moment.";

/**
 * The words for a ?error on the login, signup or account page; undefined
 * without one. `via` is the ?via of the same page.
 */
export function authRedirectError(
	code: string | null | undefined,
	via?: string | null
): string | undefined {
	if (!code) {
		return;
	}
	const words = REDIRECT_ERRORS.get(code);
	if (!words) {
		return FALLBACK;
	}
	const text = words(providerName(via));
	return text.charAt(0).toUpperCase() + text.slice(1);
}

const ALREADY_EXISTS =
	"An account with this email address already exists. Sign in, or use Forgot password on the sign-in page to choose a password for it.";

/** The codes of failed auth requests that need other words than the server's. */
const REQUEST_ERRORS = new Map<string, string>([
	["USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", ALREADY_EXISTS],
	["USER_ALREADY_EXISTS", ALREADY_EXISTS],
	[
		"INVALID_EMAIL_OR_PASSWORD",
		"Wrong email or password. If you joined with GitHub or Google, continue with that, or use Forgot password to choose a password.",
	],
	[
		"INVALID_TOKEN",
		"This password link has expired or was already used. Ask for a new one.",
	],
	[
		"PASSWORD_TOO_SHORT",
		"The password is too short. Use at least 8 characters.",
	],
	[
		"SESSION_NOT_FRESH",
		"For your safety, sign out and sign in again, then change your sign-in methods.",
	],
	// The Turnstile check of the email routes (packages/auth/src/captcha.ts).
	["MISSING_RESPONSE", CAPTCHA_WORDS.missing],
	["VERIFICATION_FAILED", CAPTCHA_WORDS.failed],
	[
		"FAILED_TO_UNLINK_LAST_ACCOUNT",
		"This is the only way to sign in to the account, so it cannot be disconnected.",
	],
]);

/** The words for a failed auth request, by its code when it has known ones. */
export function authRequestError(
	error: { code?: string; message?: string; statusText?: string } | null,
	fallback: string
): string {
	const known = error?.code ? REQUEST_ERRORS.get(error.code) : undefined;
	return known ?? (error?.message || error?.statusText || fallback);
}
