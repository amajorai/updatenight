/**
 * The one switch of token usage sharing: the API routes `un usage --sync`
 * talks to (sync, settings, a person's usage, the leaderboard), the Token
 * usage section of the account page, the usage card on profiles and the
 * leaderboard page and its link.
 *
 * On by default: the API, the site and the CLI all have it. Set
 * USAGE_SYNC_ENABLED=false on the API and the web host to take every part
 * of it down at once (the routes then answer 404, as missing routes would,
 * and the site shows none of it). Any other value, or none, means on.
 *
 * A server setting, read where a page is rendered or a request is answered;
 * never a NEXT_PUBLIC value.
 */
export const USAGE_SYNC_ENV = "USAGE_SYNC_ENABLED";

export function usageSyncEnabled(
	env: Record<string, string | undefined>
): boolean {
	return env[USAGE_SYNC_ENV]?.trim().toLowerCase() !== "false";
}
