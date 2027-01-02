/**
 * Keeps the reader tokens of the newsletter away from the analytics host.
 *
 * Some pages are opened from an email with a signed token in their
 * address (`?token=`): confirm (the newsletter, and the address of a new
 * account), unsubscribe (newsletter and alert mails) and email settings. The
 * analytics script posts the full address of the page with every event,
 * and the unsubscribe token never expires and lets its holder change that
 * reader's settings. So on these pages nothing is sent at all:
 *
 * - the script is not loaded when a visit starts on one of them
 *   (components/analytics-script.tsx),
 * - a script that is already there skips their page views (its own
 *   `data-exclude` rule, ANALYTICS_EXCLUDE),
 * - and every other event it sends by itself, such as a click on a link
 *   to another site, is dropped there (guardAnalytics). The script's rule
 *   only covers page views.
 *
 * The script posts `document.referrer` as well, so the guard depends on the
 * "no-referrer" metadata of these pages (newsletter/token-page-metadata.ts).
 */

/** The pages whose address holds a reader's token. */
export const TOKEN_PAGE_PATHS = [
	"/newsletter/confirm",
	"/newsletter/unsubscribe",
	"/newsletter/preferences",
	"/alerts/unsubscribe",
	"/confirm-email",
	"/outreach/unsubscribe",
] as const;

/** The same pages as the script's `data-exclude` attribute reads them. */
export const ANALYTICS_EXCLUDE = TOKEN_PAGE_PATHS.join(", ");

const TRAILING_SLASH_RE = /\/$/;

export function isTokenPage(pathname: string | null): boolean {
	if (!pathname) {
		return false;
	}
	const path = pathname.replace(TRAILING_SLASH_RE, "");
	return TOKEN_PAGE_PATHS.some((page) => page === path);
}

interface AnalyticsEventOptions {
	/** The script goes on with a click it held back once this is called. */
	callback?: (result?: { status: number }) => void;
}
type AnalyticsSend = (
	name: string,
	options?: AnalyticsEventOptions,
	...rest: unknown[]
) => void;

const GUARDED = Symbol("analytics events are guarded");
type GuardedSend = AnalyticsSend & { [GUARDED]?: true };

/**
 * Wraps the script's send function (`window.plausible`) so that no event
 * leaves a token page. A dropped event still calls its callback: the
 * script holds a click on an outside link back until then. Safe to call
 * again, and before the script is there (it does nothing then).
 */
export function guardAnalytics(
	target: { plausible?: unknown },
	pathnameNow: () => string
): void {
	const send = target.plausible as GuardedSend | undefined;
	if (typeof send !== "function" || send[GUARDED]) {
		return;
	}
	const guarded: GuardedSend = (name, options, ...rest) => {
		if (isTokenPage(pathnameNow())) {
			options?.callback?.();
			return;
		}
		send(name, options, ...rest);
	};
	guarded[GUARDED] = true;
	target.plausible = guarded;
}
