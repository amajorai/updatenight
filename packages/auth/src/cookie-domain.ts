export interface CookieDomainSettings {
	/** Optional override: a bare host such as updatenight.com, or "off". */
	readonly AUTH_COOKIE_DOMAIN?: string;
	/** The auth server, such as https://api.updatenight.com. */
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

function hostOf(url: string): string | null {
	try {
		const host = new URL(url).hostname.toLowerCase();
		return HOST.test(host) && !IPV4.test(host) ? host : null;
	} catch {
		return null;
	}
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
 * The web app and the auth server run on different hosts in production
 * (app.updatenight.com and api.updatenight.com). A host-only cookie of the
 * auth server never reaches the web host, so the web server cannot read the
 * session and every page that checks it on the server sends a signed-in
 * member back to /login. Scoping the cookie to the domain both hosts share
 * fixes that; the cookie stays httpOnly and secure.
 *
 * AUTH_COOKIE_DOMAIN wins when set: a bare host that both hosts are under,
 * or "off". Otherwise production derives the shared parent of the two hosts;
 * development, IP addresses and a shared host keep the host-only cookie. A
 * refused value logs one warning without the value and falls back to
 * host-only, never stopping the server.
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
		if (HOST.test(override) && covers(auth) && covers(web)) {
			return override;
		}
		console.warn(
			"AUTH_COOKIE_DOMAIN is not a bare domain that both the auth server and the web app are under; the session cookie stays host-only."
		);
		return null;
	}

	if (settings.NODE_ENV !== "production" || !(auth && web) || auth === web) {
		return null;
	}
	return sharedParent(auth, web);
}
