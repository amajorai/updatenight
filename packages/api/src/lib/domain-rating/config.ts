import { isRegistrableApex } from "@updatenight/auth/cookie-domain";
import { serverSiteUrl } from "@updatenight/env/site";

/**
 * The daily domain rating and its settings. Off unless
 * OPEN_PAGE_RANK_API_KEY is set: then no request is made and the admin page
 * says it is not set up. A new high is emailed to the team only when
 * DOMAIN_RATING_EMAIL_ENABLED is exactly "true".
 */
export const DOMAIN_RATING_KEY_ENV = "OPEN_PAGE_RANK_API_KEY";
export const DOMAIN_RATING_EMAIL_ENV = "DOMAIN_RATING_EMAIL_ENABLED";

/** Named in plain text: its terms give no right to use its logo. */
export const DOMAIN_RATING_SOURCE = {
	name: "Open Page Rank by Keywords Everywhere",
	url: "https://keywordseverywhere.com/openpagerank",
} as const;
/** The source scores from 0 to 10. */
export const DOMAIN_RATING_SCALE = 10;

export type EnvSource = Record<string, string | undefined>;

export interface DomainRatingConfig {
	apiKey: string;
	domain: string;
	mailOn: boolean;
}

// A public host name: at least two labels, the last one starting with a
// letter, so neither localhost nor an IP address.
const PUBLIC_HOST = /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/;

/** The domain the site is registered under: example.com for app.example.com. */
export function ratedDomain(source: EnvSource = process.env): string | null {
	let host: string;
	try {
		host = new URL(serverSiteUrl(source)).hostname.toLowerCase();
	} catch {
		return null;
	}
	if (!PUBLIC_HOST.test(host)) {
		return null;
	}
	while (!isRegistrableApex(host)) {
		host = host.slice(host.indexOf(".") + 1);
	}
	return host;
}

export function domainRatingMailOn(source: EnvSource = process.env): boolean {
	return source[DOMAIN_RATING_EMAIL_ENV]?.trim() === "true";
}

/** The settings of the check, or null while it is off. */
export function domainRatingConfig(
	source: EnvSource = process.env
): DomainRatingConfig | null {
	const apiKey = source[DOMAIN_RATING_KEY_ENV]?.trim();
	const domain = ratedDomain(source);
	return apiKey && domain
		? { apiKey, domain, mailOn: domainRatingMailOn(source) }
		: null;
}
