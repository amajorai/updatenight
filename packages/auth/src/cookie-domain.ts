export interface CookieDomainSettings {
	/** Optional override: a bare host such as app.updatenight.com, or "off". */
	readonly AUTH_COOKIE_DOMAIN?: string;
	/** The auth server, such as https://api.app.updatenight.com. */
	readonly BETTER_AUTH_URL: string;
	/** The web app, such as https://app.updatenight.com. */
	readonly CORS_ORIGIN: string;
	readonly NODE_ENV: string;
}

// A bare host name: lower case labels of letters, digits and inner hyphens,
// at least two labels, no scheme, port, path, wildcard or leading dot.
const HOST =
	/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

// Second-level labels under which country code domains are registered
// (example.co.uk, example.com.sg): the domain right under one of them is a
// registrable apex too.
const COUNTRY_SECOND_LEVEL = new Set([
	"ac",
	"co",
	"com",
	"edu",
	"gov",
	"ltd",
	"net",
	"org",
	"plc",
	"sch",
]);

function hostOf(url: string): string | null {
	try {
		const host = new URL(url).hostname.toLowerCase();
		return HOST.test(host) && !IPV4.test(host) ? host : null;
	} catch {
		return null;
	}
}

/**
 * True when `domain` is a registrable apex (example.com, example.co.uk) or a
 * public suffix. A cookie on it goes to every host of the site, and some of
 * those can be third parties: on updatenight.com the apex is served by
 * Substack and links.updatenight.com by Resend's click tracker.
 */
export function isRegistrableApex(domain: string): boolean {
	const labels = domain.split(".");
	if (labels.length <= 2) {
		return true;
	}
	const tld = labels.at(-1) ?? "";
	const second = labels.at(-2) ?? "";
	return (
		labels.length === 3 && tld.length === 2 && COUNTRY_SECOND_LEVEL.has(second)
	);
}

// A cookie domain is safe only when it is the web app's or the auth server's
// own host, so it covers that host and the hosts under it (all ours), and is
// not a registrable apex, whose other hosts may belong to third parties.
function isOwnHost(
	domain: string,
	auth: string | null,
	web: string | null
): boolean {
	return (domain === auth || domain === web) && !isRegistrableApex(domain);
}

// The longest domain that both hosts are equal to or end in on a label
// boundary, with at least two labels; null when they share less.
function sharedParent(a: string, b: string): string | null {
	const left = a.split(".").reverse();
	const right = b.split(".").reverse();
	const shared: string[] = [];
	for (let i = 0; i < Math.min(left.length, right.length); i++) {
		if (left[i] !== right[i]) {
			break;
		}
		shared.push(left[i] as string);
	}
	return shared.length >= 2 ? shared.reverse().join(".") : null;
}

/**
 * The domain the session cookie is scoped to, or null for a host-only cookie
 * on the auth server.
 *
 * The web app's server reads the session from the cookie, so in production
 * the cookie must reach the web host as well as the auth server. That works
 * only when the auth server runs under the web app's host, such as
 * api.app.updatenight.com under app.updatenight.com: the cookie is then
 * scoped to app.updatenight.com and the hosts under it, all of them ours.
 *
 * The cookie is never scoped to a domain that is neither host, and never to
 * the registrable apex (updatenight.com): the browser would send the session
 * token to every host under it, including Substack on the apex and Resend's
 * click tracker on links.updatenight.com. With the auth server and the web
 * app as siblings (api. and app.) the cookie stays host-only on the auth
 * server and one warning says how to fix the setup.
 *
 * AUTH_COOKIE_DOMAIN wins when set: one of the two hosts that both hosts are
 * under and that is not an apex, or "off". Otherwise production derives the
 * shared parent of the two hosts under the same rules; development, IP
 * addresses and a shared host keep the host-only cookie. A refused value
 * logs one warning without the value and falls back to host-only, never
 * stopping the server.
 */
export function sessionCookieDomain(
	settings: CookieDomainSettings
): string | null {
	const auth = hostOf(settings.BETTER_AUTH_URL);
	const web = hostOf(settings.CORS_ORIGIN);
	const override = settings.AUTH_COOKIE_DOMAIN?.trim();

	if (override) {
		if (override === "off") {
			return null;
		}
		const covers = (host: string | null) =>
			host !== null && (host === override || host.endsWith(`.${override}`));
		if (
			HOST.test(override) &&
			covers(auth) &&
			covers(web) &&
			isOwnHost(override, auth, web)
		) {
			return override;
		}
		console.warn(
			"AUTH_COOKIE_DOMAIN must be the web app's or the auth server's own host, cover both, and not be the site's apex domain; the session cookie stays host-only."
		);
		return null;
	}

	if (settings.NODE_ENV !== "production" || !(auth && web) || auth === web) {
		return null;
	}
	const parent = sharedParent(auth, web);
	if (parent === null) {
		return null;
	}
	if (!isOwnHost(parent, auth, web)) {
		console.warn(
			"The auth server and the web app share only a domain that is neither of them or is the site's apex, so the session cookie stays host-only and the web app cannot read the session. Run the auth server under the web app's host (BETTER_AUTH_URL such as https://api.app.example.com for https://app.example.com)."
		);
		return null;
	}
	return parent;
}

/** The registrable apex a host sits under, such as updatenight.com. */
function registrableApexOf(host: string): string | null {
	const labels = host.split(".");
	const three = labels.slice(-3).join(".");
	if (labels.length >= 3 && isRegistrableApex(three)) {
		return three;
	}
	return labels.length >= 2 ? labels.slice(-2).join(".") : null;
}

// Better Auth's cookies, with or without the __Secure- prefix.
const AUTH_COOKIE = /^(__Secure-)?better-auth\.[\w.-]+$/;

/**
 * Set-Cookie values that expire the auth cookies an older release scoped to
 * the site's apex (Domain=updatenight.com), for each one the request carries.
 *
 * Those cookies outlive the fix in sessionCookieDomain and keep going to every
 * host under the apex, Substack and Resend's click tracker among them. An
 * expiry with the same Domain removes only that copy while our responses
 * reach the browser on hosts below the apex (app.updatenight.com,
 * api.updatenight.com): the host-only cookie of the current release lives on
 * such a host, has no Domain and stays.
 *
 * Once the web app or the auth server runs on the apex itself (CORS_ORIGIN or
 * BETTER_AUTH_URL https://updatenight.com), the live session cookie is
 * host-only on updatenight.com. RFC 6265 (section 5.3) keys a cookie by name,
 * domain and path, so an expiry with Domain=updatenight.com names that very
 * cookie, and a browser that follows the RFC to the letter would sign the
 * reader out on every request. No expiry is sent then. The old apex cookies
 * stopped being renewed when sessionCookieDomain stopped scoping to the apex,
 * so they run out with their session lifetime.
 *
 * Empty outside production, when the request carries no auth cookie, and
 * when either host is the apex.
 */
export function legacyApexCookieClears(
	settings: CookieDomainSettings,
	cookieHeader: string | undefined
): string[] {
	if (settings.NODE_ENV !== "production" || !cookieHeader) {
		return [];
	}
	const web = hostOf(settings.CORS_ORIGIN);
	const apex = web ? registrableApexOf(web) : null;
	if (!apex || web === apex || hostOf(settings.BETTER_AUTH_URL) === apex) {
		return [];
	}
	const names = new Set<string>();
	for (const part of cookieHeader.split(";")) {
		const name = part.split("=")[0]?.trim() ?? "";
		if (AUTH_COOKIE.test(name)) {
			names.add(name);
		}
	}
	return [...names].map(
		(name) =>
			`${name}=; Domain=${apex}; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; HttpOnly; SameSite=None`
	);
}
