import { captcha } from "better-auth/plugins/captcha";

/**
 * The auth routes that need a Cloudflare Turnstile token: the five that a
 * bot can call without an account, to make accounts, guess passwords or
 * send mail to any address. /sign-in/username is the second password
 * sign-in (the username plugin is on and every account has a username); the
 * web forms never call it, but password guessing there must not skip the
 * check. Every other route (the session read, social sign-in, device
 * sign-in of the CLI, the extension and the MCP server) works without one.
 */
export const CAPTCHA_ENDPOINTS = [
	"/sign-up/email",
	"/sign-in/email",
	"/sign-in/username",
	"/request-password-reset",
	"/send-verification-email",
] as const;

/**
 * The hostnames a Turnstile token must have been issued on. A token solved
 * on any other site (or one siteverify reports with no hostname) is refused.
 */
export const CAPTCHA_HOSTNAMES = ["updatenight.com", "app.updatenight.com"];

/**
 * Cloudflare's published test secrets (always pass, always fail, token
 * already spent). Their siteverify answers carry no real hostname, so the
 * hostname check is left off for them; they cannot verify a real token.
 */
const TURNSTILE_TEST_SECRETS = new Set([
	"1x0000000000000000000000000000000AA",
	"2x0000000000000000000000000000000AA",
	"3x0000000000000000000000000000000AA",
]);

/**
 * The request header the browser sends the Turnstile token in. The Better
 * Auth captcha plugin reads it (better-auth/dist/plugins/captcha/index.mjs).
 */
export const CAPTCHA_HEADER = "x-captcha-response";

/**
 * The captcha plugin, or nothing while TURNSTILE_SECRET_KEY is not set.
 *
 * Unset (or blank) leaves the plugin out, so the five routes work as before:
 * a release can ship before the key is set in production without locking
 * anybody out. Set, each of the five routes asks Cloudflare's siteverify for
 * the token in the x-captcha-response header and refuses the request when it
 * is missing (400), not valid or issued on another hostname (403). The key is
 * read from the environment only and never written anywhere.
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
			...(TURNSTILE_TEST_SECRETS.has(key)
				? {}
				: { allowedHostnames: [...CAPTCHA_HOSTNAMES] }),
		}),
	];
}
