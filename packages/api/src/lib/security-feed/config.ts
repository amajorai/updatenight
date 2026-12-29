/**
 * The security feed and its settings. Off unless SECURITY_FEED_ENABLED is
 * exactly "true": then nothing is fetched and the page says there is nothing
 * yet. Both sources are free and need no key. With the read-only
 * GITHUB_PUBLIC_TOKEN GitHub allows more requests per hour.
 */
export const SECURITY_FEED_ENV = "SECURITY_FEED_ENABLED";

export type EnvSource = Record<string, string | undefined>;

export interface SecurityFeedConfig {
	/** Pages of advisories one run may read. */
	maxPages: number;
	/** Null without a token. */
	token: string | null;
}

/** GitHub answers 60 requests an hour without a token, so a run stays small. */
const PAGES_WITHOUT_TOKEN = 8;
const PAGES_WITH_TOKEN = 30;

/** The settings of the feed, or null while it is off. */
export function securityFeedConfig(
	source: EnvSource = process.env
): SecurityFeedConfig | null {
	if (source[SECURITY_FEED_ENV]?.trim() !== "true") {
		return null;
	}
	const token = source.GITHUB_PUBLIC_TOKEN?.trim() || null;
	return { maxPages: token ? PAGES_WITH_TOKEN : PAGES_WITHOUT_TOKEN, token };
}
