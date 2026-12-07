/**
 * Whether a cookie of this name is the session cookie of Better Auth
 * ("better-auth.session_token", or with the "__Secure-" prefix it gets
 * over https). Only the name is read; it says nothing about whether the
 * session is still valid, which only the API can tell.
 */
export function isSessionCookieName(name: string): boolean {
	return name.endsWith("session_token");
}

/** Whether a Cookie request header carries a session cookie. */
export function hasSessionCookieIn(cookieHeader: string | null): boolean {
	if (!cookieHeader) {
		return false;
	}
	return cookieHeader
		.split(";")
		.some((part) => isSessionCookieName(part.split("=")[0]?.trim() ?? ""));
}
