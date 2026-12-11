/**
 * The cookie that says the visitor hid the "Onboard your agent" card of the
 * home page. The page reads it on the server, so the card is left out on the
 * next visit and nothing flashes. The dialog stays in the account menu.
 */
export const ONBOARD_CARD_COOKIE = "un_onboard_card_closed";

/** Hidden stays hidden: a year in this browser. */
export const ONBOARD_CARD_MAX_AGE = 60 * 60 * 24 * 365;

/** Tells the other copy of the card on the page (wide and narrow) to go too. */
export const ONBOARD_CARD_CLOSED_EVENT =
	"updatenight:agent-onboarding-card-closed";

/** Whether a Cookie header or `document.cookie` carries the close. */
export function onboardCardClosed(cookies: string): boolean {
	return cookies
		.split(";")
		.some((part) => part.trim().startsWith(`${ONBOARD_CARD_COOKIE}=`));
}

/** The cookie to write when the card is hidden. */
export function onboardCardCookie(secure: boolean): string {
	return `${ONBOARD_CARD_COOKIE}=1; Max-Age=${ONBOARD_CARD_MAX_AGE}; Path=/; SameSite=Lax${secure ? "; Secure" : ""}`;
}
