/**
 * The cookie that says the visitor closed the "what is Update Night" banner
 * of the home feed. The server sets it, so the page comes without the banner
 * on the next visit and nothing flashes.
 */
export const WELCOME_COOKIE = "un_welcome_closed";

/** Closed stays closed: a year, renewed each time it is closed again. */
export const WELCOME_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * The same cookie, as the page itself writes it the moment the banner is
 * closed. The answer of the server can come late or never (a slow line, a
 * reload right after the click), and until then only this one remembers it.
 */
export function welcomeClosedCookie(protocol: string): string {
	const secure = protocol === "https:" ? "; Secure" : "";
	return `${WELCOME_COOKIE}=1; Max-Age=${WELCOME_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
}

/** The address the banner tells that it was closed. */
export const WELCOME_CLOSE_PATH = "/api/welcome";

/**
 * The route of the API server that remembers the close on the signed-in
 * account itself, so it stays closed on every device of that account.
 */
export const WELCOME_ACCOUNT_PATH = "/api/profile/welcome-closed";

/** What the home page knows about an earlier close of the banner. */
export interface WelcomeSignals {
	/** The signed-in account closed it, on any device (from its session). */
	closedByAccount: boolean;
	/** This browser has the cookie of a close. */
	closedInBrowser: boolean;
}

/** The banner shows until it was closed in this browser or by the account. */
export function showWelcomeBanner(signals: WelcomeSignals): boolean {
	return !(signals.closedInBrowser || signals.closedByAccount);
}

/** Whether the session of the signed-in account says it closed the banner. */
export function accountClosedWelcome(
	session: { user: { welcomeClosedAt?: string | null } } | null
): boolean {
	return Boolean(session?.user.welcomeClosedAt);
}
