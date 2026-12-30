/**
 * Cloudflare Turnstile for the email sign-in and sign-up of the phone app.
 *
 * The auth server asks for a Turnstile token on those routes once
 * TURNSTILE_SECRET_KEY is set there (packages/auth/src/captcha.ts) and only
 * takes tokens issued on updatenight.com. The app draws the widget in a
 * WebView whose page is given updatenight.com as its address, so the token
 * carries that hostname. The site key is public and baked in at build time
 * (EXPO_PUBLIC_TURNSTILE_SITE_KEY); without one no widget is drawn and the
 * forms send what they sent before.
 */

/** The site key of this build, or undefined when the build has none. */
export function turnstileSiteKey(
	value: string | undefined,
): string | undefined {
	const key = value?.trim();
	return key ? key : undefined;
}

// Read by its full name so Expo writes the value into the bundle.
export const TURNSTILE_SITE_KEY = turnstileSiteKey(
	process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY,
);

/** The page address the widget runs under: a hostname the server accepts. */
export const TURNSTILE_PAGE_URL = "https://updatenight.com/";

/** The header the Better Auth captcha plugin reads the token from. */
export const CAPTCHA_HEADER = "x-captcha-response";

/** Fetch options that carry the token; none without a token. */
export function captchaFetchOptions(token: string | null | undefined): {
	headers?: Record<string, string>;
} {
	return token ? { headers: { [CAPTCHA_HEADER]: token } } : {};
}

/** What the forms say about the check, in plain words. */
export const CAPTCHA_WORDS = {
	failed: "The security check failed. Please try again.",
	missing: "Please wait for the security check, then try again.",
} as const;

/** A message the widget page sends to the app. */
export type TurnstileMessage =
	| { type: "token"; token: string }
	| { type: "expired" }
	| { type: "error" };

/** Reads a message of the widget page; null for anything else. */
export function parseTurnstileMessage(data: string): TurnstileMessage | null {
	try {
		const value = JSON.parse(data) as { type?: unknown; token?: unknown };
		if (value.type === "token" && typeof value.token === "string") {
			return { type: "token", token: value.token };
		}
		if (value.type === "expired" || value.type === "error") {
			return { type: value.type };
		}
	} catch {
		// Not one of ours.
	}
	return null;
}

/** The widget page: Turnstile's script, one flexible widget, no other UI. */
export function turnstileHtml(
	siteKey: string,
	theme: "light" | "dark",
): string {
	const options = JSON.stringify({ sitekey: siteKey, theme, size: "flexible" });
	const background = theme === "dark" ? "#252525" : "#ffffff";
	return `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>html,body{margin:0;padding:0;background:${background};}#widget{width:100%;}</style>
<script>
function send(message){window.ReactNativeWebView.postMessage(JSON.stringify(message));}
function onTurnstileLoad(){
	var options=${options};
	options.callback=function(token){send({type:"token",token:token});};
	options["expired-callback"]=function(){send({type:"expired"});};
	options["error-callback"]=function(){send({type:"error"});};
	window.turnstile.render("#widget",options);
}
</script>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad" onerror="send({type:'error'})" async defer></script>
</head><body><div id="widget"></div></body></html>`;
}
