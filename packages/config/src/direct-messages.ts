/**
 * The one switch of direct messages: the API routes under /api/messages, the
 * messages pages, the Message button on profiles, the row in the account menu
 * and the section of the account page.
 *
 * Off by default. Set DIRECT_MESSAGES_ENABLED=true on the API server; the web
 * app asks GET /api/capabilities, so the web host needs no value of its own.
 * While it is off the routes answer 404, as missing routes would, and the
 * site shows none of it. Any other value, or none, means off.
 */
export const DIRECT_MESSAGES_ENV = "DIRECT_MESSAGES_ENABLED";

export function directMessagesEnabled(
	env: Record<string, string | undefined>
): boolean {
	return env[DIRECT_MESSAGES_ENV]?.trim().toLowerCase() === "true";
}
