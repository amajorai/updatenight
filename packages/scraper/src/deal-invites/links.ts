/**
 * The signed links of an invite: the merchant's form link, the unsubscribe
 * page, and the address a mail program posts the one-click unsubscribe to.
 *
 * The form token is bound to the contact and the campaign and expires when
 * the campaign ends. The unsubscribe token is bound to the contact and
 * never expires. Both are signed with DEALS_TOKEN_SECRET (deal-tokens in
 * the db package); without a usable secret nothing is signed and this
 * throws, so an email never goes out with a link that does not work.
 */
import {
	type DealTokenKeys,
	signDealFormToken,
	signUnsubscribeToken,
} from "@updatenight/db/deal-tokens";
import { serverSiteUrl } from "@updatenight/env/site";
import type { InviteLinks } from "./template.ts";

/**
 * The env names of the public addresses the links point to. The site address
 * of an invite is DEALS_PUBLIC_SITE_URL when it is set, else the server's
 * one site address (SITE_URL, packages/env/src/site.ts).
 */
export const DEALS_SITE_URL_ENV = "DEALS_PUBLIC_SITE_URL";
export const DEALS_API_URL_ENV = "DEALS_PUBLIC_API_URL";

export const DEFAULT_API_URL = "https://api.updatenight.com";

const TRAILING_SLASHES_RE = /\/+$/;

/**
 * The origin of a public address, or a thrown error. Links in an email
 * must be https and must name a host only: no path, query, user name or
 * port tricks from a setting.
 */
export function publicOrigin(name: string, value: string): string {
	const text = value.trim().replace(TRAILING_SLASHES_RE, "");
	if (!URL.canParse(text)) {
		throw new Error(`${name} is not a web address`);
	}
	const url = new URL(text);
	if (url.protocol !== "https:") {
		throw new Error(`${name} must start with https://`);
	}
	if (url.username || url.password || url.search || url.hash) {
		throw new Error(`${name} must be an origin only`);
	}
	if (url.pathname !== "/" && url.pathname !== "") {
		throw new Error(`${name} must not hold a path`);
	}
	return url.origin;
}

export interface SignedLinkOptions {
	/** The origin of the API host, for the one-click unsubscribe POST. */
	apiUrl: string;
	keys: DealTokenKeys | null;
	/** The origin of the web app, for the form and the unsubscribe page. */
	siteUrl: string;
}

/** Links with real signed tokens, for the dry run and the send path. */
export function signedInviteLinks(options: SignedLinkOptions): InviteLinks {
	const site = publicOrigin(DEALS_SITE_URL_ENV, options.siteUrl);
	const api = publicOrigin(DEALS_API_URL_ENV, options.apiUrl);
	const { keys } = options;
	return (contact, campaign) => {
		const form = signDealFormToken(keys, {
			contactId: contact._id,
			campaignId: campaign._id,
			expiresAt: campaign.endsAt,
		});
		const unsubscribe = signUnsubscribeToken(keys, { contactId: contact._id });
		return {
			formUrl: `${site}/deals/submit?token=${form}`,
			unsubscribeUrl: `${site}/deals/unsubscribe?token=${unsubscribe}`,
			oneClickUnsubscribeUrl: `${api}/api/deals/unsubscribe?token=${unsubscribe}`,
		};
	};
}

/**
 * The public addresses from the environment, with the live defaults. The
 * site address falls back to the server's SITE_URL, then to its default.
 */
export function readLinkOrigins(env: Record<string, string | undefined>): {
	apiUrl: string;
	siteUrl: string;
} {
	return {
		siteUrl: env[DEALS_SITE_URL_ENV]?.trim() || serverSiteUrl(env),
		apiUrl: env[DEALS_API_URL_ENV]?.trim() || DEFAULT_API_URL,
	};
}
