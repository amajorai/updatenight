import { getSafeRedirectPath } from "@updatenight/auth/redirect";
import { safeRedirect } from "@updatenight/config/security";
import { isBarePage } from "@/src/lib/nav";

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

/**
 * Where a sign in from the dialog sends a user: the `redirect` the link asked
 * for, else back to the page under the dialog, so they stay where they were.
 * Both go through the same guard as the full page. A page under that is
 * itself a sign in page is skipped.
 */
export function authDialogReturnPath(
	redirect: string | string[] | undefined,
	pageUnder: string | null | undefined
): string {
	const asked = Array.isArray(redirect) ? redirect[0] : redirect;
	if (asked) {
		return authReturnPath(asked);
	}
	if (pageUnder && !isBarePage(pageUnder)) {
		return authReturnPath(pageUnder);
	}
	return authReturnPath(undefined);
}
