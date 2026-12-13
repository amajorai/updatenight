import { authClient } from "@/src/lib/auth-client";
import { authRequestError } from "@/src/lib/auth-errors";
import { captchaFetchOptions } from "@/src/lib/turnstile";

/** The page the emailed password link opens (app/(auth)/reset-password). */
export const PASSWORD_PAGE = "/reset-password";

/**
 * Asks the server to mail the password link to `email`: "Forgot password" on
 * the login page, and "Set a password" or "Change password" on the Account
 * page. The server answers the same whether or not an account has that
 * address, so nobody learns from here who has an account.
 *
 * Returns the words of the failure, or undefined when the request went through.
 */
export async function requestPasswordLink(
	email: string,
	/** The Turnstile token of the form (src/lib/turnstile.ts), when it has one. */
	captchaToken?: string
): Promise<string | undefined> {
	const fallback = "The email could not be sent. Try again in a moment.";
	try {
		const { error } = await authClient.requestPasswordReset(
			{
				email,
				redirectTo: `${window.location.origin}${PASSWORD_PAGE}`,
			},
			captchaFetchOptions(captchaToken)
		);
		return error ? authRequestError(error, fallback) : undefined;
	} catch {
		return fallback;
	}
}
