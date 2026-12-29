/**
 * The links of one email. Every reader gets their own: clicks go through
 * the tracking address of their delivery, and the unsubscribe and settings
 * links carry a token signed for them alone. Without a usable signing
 * secret this throws, so an email never goes out with a link that does
 * not work.
 */
import { DAILY_DIGEST_SOLD } from "@updatenight/config/newsletter";
import {
	type NewsletterTokenKeys,
	signClickToken,
	signManageToken,
	signOpenToken,
} from "@updatenight/db/newsletter-tokens";
import type { NewsletterSettings } from "./config.ts";
import type { RenderLinks } from "./template.ts";

type Origins = Pick<NewsletterSettings, "apiUrl" | "siteUrl">;

export interface RecipientLinks extends RenderLinks {
	/** Where a mail program posts the one-click unsubscribe (RFC 8058). */
	oneClickUnsubscribeUrl: string;
}

export interface RecipientLinkInput {
	deliveryId: string;
	/** The stored links of the issue, in the order of the tracking indexes. */
	issueLinks: readonly { url: string }[];
	keys: NewsletterTokenKeys | null;
	settings: Origins;
	slug: string;
	subscriberId: string;
}

const FOR_YOU_SLUG = "for-you-";

/**
 * The page of an issue in the web archive. A For You issue differs per
 * member and has no public page, so it gets no link.
 */
export function issuePageUrl(siteUrl: string, slug: string): string {
	return slug.startsWith(FOR_YOU_SLUG) ? "" : `${siteUrl}/newsletter/${slug}`;
}

/** The pages every email points to, whoever reads it. */
function sharedLinks(settings: Origins, slug: string) {
	return {
		siteUrl: settings.siteUrl,
		webViewUrl: issuePageUrl(settings.siteUrl, slug),
		// The daily offer of the weekly, only while a plan sells the daily.
		upgradeUrl: DAILY_DIGEST_SOLD ? `${settings.siteUrl}/pricing` : "",
	};
}

/** The footer links and the one-click address of one manage token. */
function manageLinks(settings: Origins, manageToken: string) {
	return {
		unsubscribeUrl: unsubscribePageUrl(settings, manageToken),
		preferencesUrl: `${settings.siteUrl}/newsletter/preferences?token=${manageToken}`,
		oneClickUnsubscribeUrl: oneClickUnsubscribeUrl(settings, manageToken),
	};
}

/** Links with real signed tokens, for an email that goes to a reader. */
export function recipientLinks(input: RecipientLinkInput): RecipientLinks {
	const { deliveryId, keys, settings, subscriberId } = input;
	const manage = signManageToken(keys, { subscriberId, deliveryId });
	const open = signOpenToken(keys, { deliveryId });
	const indexes = new Map<string, number>();
	for (const [index, link] of input.issueLinks.entries()) {
		if (!indexes.has(link.url)) {
			indexes.set(link.url, index);
		}
	}
	const api = `${settings.apiUrl}/api/newsletter`;
	return {
		...sharedLinks(settings, input.slug),
		...manageLinks(settings, manage),
		openPixelUrl: `${api}/o/${open}.gif`,
		// An address that is not a stored link of the issue is not tracked.
		track: (url) => {
			const linkIndex = indexes.get(url);
			return linkIndex === undefined
				? url
				: `${api}/c/${signClickToken(keys, { deliveryId, linkIndex })}`;
		},
	};
}

/**
 * Links of a test email: signed for the reader row of the address it goes
 * to, like a reader's, so its unsubscribe link, settings link and one-click
 * header work, but without a delivery, an open pixel or tracked links.
 */
export function testLinks(input: {
	keys: NewsletterTokenKeys | null;
	settings: Origins;
	slug: string;
	subscriberId: string;
}): RecipientLinks {
	const manage = signManageToken(input.keys, {
		subscriberId: input.subscriberId,
	});
	return {
		...sharedLinks(input.settings, input.slug),
		...manageLinks(input.settings, manage),
		openPixelUrl: null,
		track: (url) => url,
	};
}

/**
 * Links without tokens and without tracking, for the admin preview, which
 * is never mailed. Unsubscribe and settings lead to the newsletter page,
 * where nothing can be changed without a token.
 */
export function plainLinks(settings: Origins, slug: string): RenderLinks {
	return {
		...sharedLinks(settings, slug),
		openPixelUrl: null,
		unsubscribeUrl: `${settings.siteUrl}/newsletter`,
		preferencesUrl: `${settings.siteUrl}/newsletter`,
		track: (url) => url,
	};
}

/** The confirmation page of one subscriber. */
export function confirmUrl(settings: Origins, token: string): string {
	return `${settings.siteUrl}/newsletter/confirm?token=${token}`;
}

/** The unsubscribe page of a manage token. It asks before it changes anything. */
export function unsubscribePageUrl(
	settings: Pick<Origins, "siteUrl">,
	manageToken: string
): string {
	return `${settings.siteUrl}/newsletter/unsubscribe?token=${manageToken}`;
}

/**
 * The List-Unsubscribe address of a manage token. A mail program posts to
 * it to unsubscribe in one click (RFC 8058). One that cannot post opens it
 * in a browser instead, and that GET only leads on to the unsubscribe page,
 * so a person sees a page and not an API answer, and a link scanner changes
 * nothing.
 */
export function oneClickUnsubscribeUrl(
	settings: Origins,
	manageToken: string
): string {
	return `${settings.apiUrl}/api/newsletter/u/${manageToken}`;
}
