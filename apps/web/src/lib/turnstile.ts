/**
 * Cloudflare Turnstile on the email sign-in, sign-up and password link
 * forms. The auth server checks the token on those routes once
 * TURNSTILE_SECRET_KEY is set there (packages/auth/src/captcha.ts).
 *
 * The site key is public and baked into the build
 * (NEXT_PUBLIC_TURNSTILE_SITE_KEY, a build argument of apps/web/Dockerfile).
 * Without it no widget is drawn and the forms send what they always sent.
 */

/** The site key of this build, or undefined when the build has none. */
export function turnstileSiteKey(
	value: string | undefined
): string | undefined {
	const key = value?.trim();
	return key ? key : undefined;
}

// Spelled out in full so Next.js writes the value into the client bundle.
export const TURNSTILE_SITE_KEY = turnstileSiteKey(
	process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
);

/** Turnstile's script, in explicit mode: the forms draw the widget themselves. */
export const TURNSTILE_SCRIPT_URL =
	"https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/**
 * The header the Better Auth captcha plugin reads the token from
 * (CAPTCHA_HEADER in packages/auth/src/captcha.ts).
 */
export const CAPTCHA_HEADER = "x-captcha-response";

/** Fetch options that carry the token; none without a token. */
export function captchaFetchOptions(token: string | null | undefined): {
	headers?: Record<string, string>;
} {
	return token ? { headers: { [CAPTCHA_HEADER]: token } } : {};
}

/**
 * Sends one request with the token of the check, then starts a new check,
 * whether the request worked or not: a token works once, and the form can
 * come back after one that worked ("Use another address", "Start again").
 */
export async function withCheckToken<T>(
	check: { reset: () => void; token: () => string | undefined },
	send: (token: string | undefined) => Promise<T>
): Promise<T> {
	try {
		return await send(check.token());
	} finally {
		check.reset();
	}
}

/** The widget's theme for the site's resolved theme. */
export function turnstileTheme(
	resolvedTheme: string | undefined
): "dark" | "light" {
	return resolvedTheme === "dark" ? "dark" : "light";
}

/** What the forms say about the check, in plain words. */
export const CAPTCHA_WORDS = {
	failed: "The security check failed. Please try again.",
	missing: "Please complete the security check, then try again.",
	slow: "The security check is taking longer than usual. Please try again in a moment.",
	unavailable:
		"The security check did not work. Try again, or refresh the page.",
} as const;

/**
 * What the forms ask of the widget. Every option and its default:
 * developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations
 */
export interface TurnstileOptions {
	appearance: "always" | "interaction-only";
	"before-interactive-callback": () => void;
	callback: (token: string) => void;
	"error-callback": (code?: unknown) => boolean;
	"expired-callback": () => void;
	"refresh-expired": "auto" | "never";
	"refresh-timeout": "auto" | "manual";
	retry: "never";
	sitekey: string;
	theme: "dark" | "light";
	"unsupported-callback": () => void;
}

/** The parts of window.turnstile the forms use. */
export interface TurnstileApi {
	remove: (widgetId: string) => void;
	render: (
		container: HTMLElement,
		options: TurnstileOptions
	) => string | undefined;
	reset: (widgetId: string) => void;
}

declare global {
	interface Window {
		turnstile?: TurnstileApi;
	}
}

let loading: Promise<TurnstileApi> | undefined;

/** Loads Turnstile's script once per page; a failed load can be tried again. */
export function loadTurnstile(): Promise<TurnstileApi> {
	if (window.turnstile) {
		return Promise.resolve(window.turnstile);
	}
	if (!loading) {
		loading = new Promise<TurnstileApi>((resolve, reject) => {
			const script = document.createElement("script");
			script.src = TURNSTILE_SCRIPT_URL;
			script.async = true;
			script.onload = () => {
				if (window.turnstile) {
					resolve(window.turnstile);
				} else {
					loading = undefined;
					reject(new Error("Turnstile did not start"));
				}
			};
			script.onerror = () => {
				loading = undefined;
				script.remove();
				reject(new Error("Turnstile did not load"));
			};
			document.head.appendChild(script);
		});
	}
	return loading;
}
