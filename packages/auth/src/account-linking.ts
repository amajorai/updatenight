/**
 * How the sign-in methods of one address are joined to one account. Pure (no
 * database, no settings), so the web app reads the error codes from here too.
 *
 * One address is one account, whichever way the visitor comes in:
 *
 * - A provider sign-in (GitHub, Google) whose provider vouches for the
 *   address joins the account that already has that address, also when that
 *   account was made with a password and never verified. The address is then
 *   proven, so the password and the sessions from before are removed
 *   (verified-address.ts): they may belong to anybody who typed the address.
 * - An account made with a provider gets a password by the emailed link
 *   (password-reset.ts).
 * - A signed-in account connects or disconnects a provider on the Account
 *   page (link-social, unlink-account).
 */

/** Refused: a provider sign-up whose address the provider has not verified. */
export const SOCIAL_SIGNUP_EMAIL_UNVERIFIED = "social_signup_email_unverified";

/** Refused: joining a provider whose address the provider has not verified. */
export const SOCIAL_LINK_EMAIL_UNVERIFIED = "social_link_email_unverified";

/**
 * `account.accountLinking` of the auth server.
 *
 * `requireLocalEmailVerified` is off because sign-up with a password does
 * not verify the address: with it on, a provider sign-in could never join
 * such an account.
 *
 * Left out on purpose:
 * - `trustedProviders`: a trusted provider is joined without checking that
 *   it verified the address. Every join here needs that proof.
 * - `allowDifferentEmails`: a provider with another address would stay on an
 *   unverified account after its real owner proves the address.
 * - `allowUnlinkingAll`: the last sign-in method cannot be removed.
 */
export const accountLinkingOptions = {
	enabled: true,
	requireLocalEmailVerified: false,
} as const;

interface ProvisionedUser {
	source: { action: string; method: string };
	user: { emailVerified?: unknown };
}

interface Refusal {
	error: string;
	errorDescription: string;
}

// What a provider without a verified address is told, by what it tried.
const REFUSALS: ReadonlyMap<string, Refusal> = new Map([
	[
		"create-user",
		{
			error: SOCIAL_SIGNUP_EMAIL_UNVERIFIED,
			errorDescription:
				"Verify the email address at the provider, then sign in again",
		},
	],
	[
		"link-account",
		{
			error: SOCIAL_LINK_EMAIL_UNVERIFIED,
			errorDescription:
				"Verify the email address at the provider, then connect it again",
		},
	],
]);

/**
 * `user.validateUserInfo` of the auth server: a provider may create or join
 * an account only with an address it has verified. Without this, a provider
 * account with somebody else's unverified address would create an account
 * for that address. Signing in again with a provider that is already joined
 * is not checked, and neither is any other way of signing up.
 */
export function validateSocialUserInfo(
	data: ProvisionedUser
): Refusal | undefined {
	const vouched =
		data.source.method !== "oauth" || data.user.emailVerified === true;
	return vouched ? undefined : REFUSALS.get(data.source.action);
}
