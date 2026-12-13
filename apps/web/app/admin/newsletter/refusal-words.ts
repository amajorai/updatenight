/**
 * The plain words of a refusal of the admin newsletter, by its status. One
 * list for the calls of the admin API (newsletter-fetch.ts) and the route
 * handlers that check the admin themselves (admin-route.ts).
 */
export const STATUS_MESSAGES: Readonly<Record<number, string>> = {
	400: "The server refused these values. Check them and try again.",
	401: "Your session has ended. Sign in again with an admin account.",
	403: "This account cannot do this. Sign in with an admin account.",
	404: "Not found. It may have been removed.",
	409: "This cannot be done in the state the issue is in.",
	413: "The file is too large for one import.",
};

/** The words of a status that has none of its own. */
export const NOT_NOW_MESSAGE =
	"The server could not do this right now. Try again in a minute.";

export function statusMessage(status: number): string {
	return STATUS_MESSAGES[status] ?? NOT_NOW_MESSAGE;
}
