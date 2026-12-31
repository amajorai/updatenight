import type { Context } from "hono";
import type { AppEnv } from "../types.ts";

/** Why a search was refused. The 429 answer names it. */
export type SearchLimitAnswerReason =
	| "anonymous_limit"
	| "daily_limit"
	| "global_budget"
	| "rate_limit";

export const SEARCH_LIMIT_MESSAGES: Record<SearchLimitAnswerReason, string> = {
	anonymous_limit:
		"Search limit for visitors reached. Sign in for a higher limit or try again later.",
	daily_limit:
		"Daily search limit of your plan reached. You can search again within 24 hours.",
	global_budget:
		"Search for visitors is busy right now. Sign in or try again later.",
	rate_limit: "Too many searches in a short time. Try again in a minute.",
};

/**
 * The one answer of a limited search: 429 with a reason a client can act on.
 * Shared by the search route and the quick search of the composer.
 */
export function searchLimited(
	c: Context<AppEnv>,
	reason: SearchLimitAnswerReason,
	retryAfterSeconds: number
) {
	c.header("Retry-After", String(retryAfterSeconds));
	return c.json(
		{ error: SEARCH_LIMIT_MESSAGES[reason], reason, retryAfterSeconds },
		429
	);
}
