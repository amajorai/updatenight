import { authClient } from "@/src/lib/auth-client";
import { authRequestError } from "@/src/lib/auth-errors";
import { captchaFetchOptions } from "@/src/lib/turnstile";

/** The page the emailed verification link ends on, unless a page asks. */
export const VERIFIED_PAGE = "/account";

/** The address the emailed link ends on: `returnPath` on this site. */
export function verifiedPageUrl(
	origin: string,
	returnPath: string = VERIFIED_PAGE
): string {
	return `${origin}${returnPath}`;
}

export const VERIFICATION_WORDS = {
	failed: "The email could not be sent. Try again in a moment.",
	limited: "Too many tries. Wait ten minutes, then try again.",
	/** The address was verified in another tab or on another device. */
	verified: "Your email is already verified. Reload the page to see it.",
} as const;

interface RequestFailure {
	code?: string;
	message?: string;
	status?: number;
	statusText?: string;
}

/** The words for a verification email the server did not send. */
export function verificationFailureText(error: RequestFailure): string {
	if (error.status === 429) {
		return VERIFICATION_WORDS.limited;
	}
	if (error.code === "EMAIL_ALREADY_VERIFIED") {
		return VERIFICATION_WORDS.verified;
	}
	return authRequestError(error, VERIFICATION_WORDS.failed);
}

/**
 * Mails the signed-in member a new link that verifies the address of their
 * account. The server allows a few per visitor in ten minutes
 * (packages/auth/src/rate-limit.ts).
 *
 * Returns the words of the failure, or undefined when the email went out.
 */
export async function requestVerificationLink(
	email: string,
	/** The Turnstile token (src/lib/turnstile.ts), when the build has one. */
	captchaToken?: string,
	/** The page of this site the link leads back to. */
	returnPath?: string
): Promise<string | undefined> {
	try {
		const { error } = await authClient.sendVerificationEmail(
			{
				callbackURL: verifiedPageUrl(window.location.origin, returnPath),
				email,
			},
			captchaFetchOptions(captchaToken)
		);
		return error ? verificationFailureText(error) : undefined;
	} catch {
		return VERIFICATION_WORDS.failed;
	}
}
