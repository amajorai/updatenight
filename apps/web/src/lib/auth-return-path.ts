import { getSafeRedirectPath } from "@updatenight/auth/redirect";
import { safeRedirect } from "@updatenight/config/security";

/**
 * Where the login and signup pages send a user: the `redirect` query value
 * when it is a same-origin path, else the dashboard. Both checks must pass:
 * the shared guard rejects backslashes and control characters, then the URL
 * parse confirms a same-origin path.
 */
export function authReturnPath(
	redirect: string | string[] | undefined
): string {
	const value = Array.isArray(redirect) ? redirect[0] : redirect;
	return getSafeRedirectPath(safeRedirect(value));
}
