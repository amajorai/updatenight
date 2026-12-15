/**
 * The one switch of token usage sharing: the API routes `un usage --sync`
 * talks to (sync, settings, a person's usage, the leaderboard), the Token
 * usage section of the account page, the usage card on profiles and the
 * leaderboard page and its link.
 *
 * Off by default, because the `un` CLI that sends the usage is not on npm
 * yet. Set USAGE_SYNC_ENABLED=true on the API and the web host to turn every
 * part of it on at once. While it is off the routes answer 404, as missing
 * routes would, and the site shows none of it. Any other value, or none,
 * means off.
 *
 * A server setting, read where a page is rendered or a request is answered;
 * never a NEXT_PUBLIC value.
 */
export const USAGE_SYNC_ENV = "USAGE_SYNC_ENABLED";

export function usageSyncEnabled(
	env: Record<string, string | undefined>
): boolean {
	return env[USAGE_SYNC_ENV]?.trim().toLowerCase() === "true";
}
