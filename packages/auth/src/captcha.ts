import { captcha } from "better-auth/plugins/captcha";

/**
 * The auth routes that need a Cloudflare Turnstile token: the four that a
 * bot can call without an account, to make accounts, guess passwords or
 * send mail to any address. Every other route (the session read, social
 * sign-in, device sign-in of the CLI, the extension and the MCP server)
 * works without one.
 */
export const CAPTCHA_ENDPOINTS = [
	"/sign-up/email",
	"/sign-in/email",
	"/request-password-reset",
	"/send-verification-email",
] as const;

/**
 * The request header the browser sends the Turnstile token in. The Better
 * Auth captcha plugin reads it (better-auth/dist/plugins/captcha/index.mjs).
 */
export const CAPTCHA_HEADER = "x-captcha-response";

/**
 * The captcha plugin, or nothing while TURNSTILE_SECRET_KEY is not set.
 *
 * Unset (or blank) leaves the plugin out, so the four routes work as before:
 * a release can ship before the key is set in production without locking
 * anybody out. Set, each of the four routes asks Cloudflare's siteverify for
 * the token in the x-captcha-response header and refuses the request when it
 * is missing (400) or not valid (403). The key is read from the environment
 * only and never written anywhere.
 */
export function captchaPlugins(
	secretKey: string | undefined
): ReturnType<typeof captcha>[] {
	const key = secretKey?.trim();
	if (!key) {
		return [];
	}
	return [
		captcha({
			provider: "cloudflare-turnstile",
			secretKey: key,
			endpoints: [...CAPTCHA_ENDPOINTS],
		}),
	];
}
