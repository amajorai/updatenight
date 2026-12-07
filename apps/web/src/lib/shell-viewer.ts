import "server-only";
import { cookies } from "next/headers";
import { isSessionCookieName } from "@/src/lib/session-cookie";

/**
 * Whether this request carries a session cookie. The shell uses it as a
 * hint only, to draw the signed-in rail and tab bar at once and not shift
 * them when the browser session arrives. It names nobody, so pages that are
 * kept for offline use still hold nothing personal.
 */
export async function hasSessionCookie(): Promise<boolean> {
	const jar = await cookies();
	return jar.getAll().some((cookie) => isSessionCookieName(cookie.name));
}
