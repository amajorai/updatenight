import { authClient } from "@/src/lib/auth-client";
import { authRequestError } from "@/src/lib/auth-errors";
import { captchaFetchOptions } from "@/src/lib/turnstile";

/** The page the emailed password link opens (app/(auth)/reset-password). */
export const PASSWORD_PAGE = "/reset-password";

/** The address the emailed link opens, with the page to go to after it. */
export function passwordPageUrl(origin: string, redirect?: string): string {
	const page = `${origin}${PASSWORD_PAGE}`;
	return redirect ? `${page}?redirect=${encodeURIComponent(redirect)}` : page;
}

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
	captchaToken?: string,
	/** The page the person wanted when they were asked to sign in. */
	redirect?: string
): Promise<string | undefined> {
	const fallback = "The email could not be sent. Try again in a moment.";
	try {
		const { error } = await authClient.requestPasswordReset(
			{
				email,
				redirectTo: passwordPageUrl(window.location.origin, redirect),
			},
			captchaFetchOptions(captchaToken)
		);
		return error ? authRequestError(error, fallback) : undefined;
	} catch {
		return fallback;
	}
}
