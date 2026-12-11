/**
 * The app's theme, carried to the docs site. next-themes keeps the choice in
 * localStorage, which each origin has to itself, so docs.updatenight.com
 * cannot read what app.updatenight.com stored. The app also writes the
 * choice into this cookie on the shared parent domain, and the docs copy it
 * into their own localStorage before next-themes reads it
 * (THEME_FROM_COOKIE_SCRIPT, in the docs' <head>, apps/fumadocs/src/app/layout.tsx).
 */
export const THEME_COOKIE = "un-theme";

/** The key next-themes stores the theme under: its default, in both sites. */
export const THEME_STORAGE_KEY = "theme";

/** The values next-themes stores. */
export const THEMES = ["light", "dark", "system"] as const;

/** The parent domain of the app and the docs. */
const SHARED_DOMAIN = "updatenight.com";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/**
 * The domain the cookie is set on: the parent domain on any of its hosts, so
 * every subdomain sees it; none elsewhere (localhost, a preview host), where
 * the cookie stays with the host. Cookies ignore the port, so a local app and
 * local docs share it too.
 */
export function themeCookieDomain(hostname: string): string | null {
	return hostname === SHARED_DOMAIN || hostname.endsWith(`.${SHARED_DOMAIN}`)
		? SHARED_DOMAIN
		: null;
}

/** The Set-Cookie text for a theme, or null for a value that is not one. */
export function themeCookie(
	theme: string,
	hostname: string,
	secure: boolean
): string | null {
	if (!(THEMES as readonly string[]).includes(theme)) {
		return null;
	}
	const domain = themeCookieDomain(hostname);
	return [
		`${THEME_COOKIE}=${theme}`,
		"Path=/",
		`Max-Age=${ONE_YEAR_SECONDS}`,
		"SameSite=Lax",
		...(domain ? [`Domain=${domain}`] : []),
		...(secure ? ["Secure"] : []),
	].join("; ");
}

/**
 * Inline script for the docs' <head>: copies a theme from the cookie into
 * localStorage, where next-themes' own script reads it a moment later. It
 * accepts only the three values, and does nothing without the cookie.
 */
export const THEME_FROM_COOKIE_SCRIPT = `try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(${THEMES.join("|")})(?:;|$)/);if(m)localStorage.setItem(${JSON.stringify(THEME_STORAGE_KEY)},m[1])}catch(e){}`;
