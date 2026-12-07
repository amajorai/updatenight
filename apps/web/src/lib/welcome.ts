/**
 * The cookie that says the visitor closed the "what is Update Night" banner
 * of the home feed. The server sets it, so the page comes without the banner
 * on the next visit and nothing flashes.
 */
export const WELCOME_COOKIE = "un_welcome_closed";

/** Closed stays closed: a year, renewed each time it is closed again. */
export const WELCOME_MAX_AGE = 60 * 60 * 24 * 365;

/** The address the banner tells that it was closed. */
export const WELCOME_CLOSE_PATH = "/api/welcome";
