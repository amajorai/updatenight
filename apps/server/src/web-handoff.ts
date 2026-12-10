/**
 * Sends a sign-in step that reached the API host on to the web host, so the
 * session cookie it sets lands where the web app reads it.
 *
 * The browser talks to the API through the web host (apps/web/next.config.ts
 * forwards /api there), so the web host holds the session cookie and the
 * OAuth state cookie. Two steps still arrive at the API host itself:
 *
 * - the OAuth callback, because the redirect URI registered with GitHub is
 *   the API host's own address;
 * - the email verification link, which carries the API host's address.
 *
 * Answered here, the state cookie would be missing (it lives on the web host)
 * and a new session cookie would stay on the API host. Answered on the web
 * host, both work.
 *
 * A callback whose request already carries a state cookie started on the API
 * host itself (the native app, device sign-in) and is answered here. The
 * `via=web` marker stops a second hand-off of a request the web host already
 * forwarded; Better Auth drops query keys it does not know.
 */

const STATE_COOKIE = /(?:^|;\s*)(?:__Secure-)?better-auth\.(?:oauth_)?state=/;
const HANDOFF_PATH = /^\/api\/auth\/(?:callback\/[A-Za-z0-9_-]+|verify-email)$/;
export const HANDOFF_MARKER = "via";
const HANDOFF_VALUE = "web";

export interface HandoffRequest {
	readonly cookie: string | null | undefined;
	readonly method: string;
	readonly url: string;
}

/** The web host address to continue at, or null to answer here. */
export function webHandoffLocation(
	request: HandoffRequest,
	webOrigin: string
): string | null {
	if (request.method !== "GET") {
		return null;
	}
	let url: URL;
	let web: URL;
	try {
		url = new URL(request.url);
		web = new URL(webOrigin);
	} catch {
		return null;
	}
	if (!HANDOFF_PATH.test(url.pathname)) {
		return null;
	}
	if (url.searchParams.get(HANDOFF_MARKER) === HANDOFF_VALUE) {
		return null;
	}
	if (url.host === web.host) {
		return null;
	}
	if (
		url.pathname.startsWith("/api/auth/callback/") &&
		STATE_COOKIE.test(request.cookie ?? "")
	) {
		return null;
	}
	const search = new URLSearchParams(url.search);
	search.set(HANDOFF_MARKER, HANDOFF_VALUE);
	return `${web.origin}${url.pathname}?${search.toString()}`;
}
