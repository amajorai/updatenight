/**
 * The invite and reminder emails, from the deals plan's template text.
 * Bump TEMPLATE_VERSION on every change of the wording: each OutboundEmail
 * row records the version it was rendered with, and the owner approves a
 * version before anything sends.
 *
 * The form and unsubscribe links come from an injected InviteLinks
 * function. The signed tokens behind them belong to the send path
 * (deals-owner), so nothing here builds a token.
 *
 * Every email carries the one-click unsubscribe headers (List-Unsubscribe
 * and List-Unsubscribe-Post, RFC 8058) on the same unsubscribe link, and a
 * line that says why the merchant gets it: its opt-in for useSend mail, or
 * the public page of its business address for cold mail.
 */
import {
	type MerchantConsentSource,
	type OutboundEmailKind,
	WORLDWIDE,
} from "@updatenight/types/deals";
import {
	DEFAULT_CONTACT_KIND,
	FEATURED_PRICE_BY_KIND,
	SENDER_LINE,
} from "./config.ts";
import { ADV_LABEL, hasConsent, ONE_CLICK_POST } from "./route.ts";
import type { InviteCampaign, InviteContact } from "./store.ts";

const WWW_RE = /^www\./;
const WHITESPACE_RE = /\s+/g;

export const TEMPLATE_VERSION = "deal-invite-2026-11-29.2";

/** The Spam Control Act label every subject starts with, and its space. */
export const ADV_PREFIX = `${ADV_LABEL} `;

export interface InviteLinkSet {
	formUrl: string;
	/**
	 * Where a mail program posts the one-click unsubscribe (the address in
	 * the List-Unsubscribe header). Left out, the header uses unsubscribeUrl.
	 */
	oneClickUnsubscribeUrl?: string;
	/** The link in the body: a page with a button to confirm. */
	unsubscribeUrl: string;
}

/** Builds the owner form and unsubscribe links of one contact. */
export type InviteLinks = (
	contact: InviteContact,
	campaign: InviteCampaign
) => InviteLinkSet | Promise<InviteLinkSet>;

export interface RenderedEmail {
	/** List-Unsubscribe and List-Unsubscribe-Post (one-click). */
	headers: Record<string, string>;
	html: string;
	subject: string;
	templateVersion: string;
	text: string;
}

const COUNTRY_NAMES: Record<string, string> = {
	[WORLDWIDE]: "worldwide",
	SG: "Singapore",
	MY: "Malaysia",
	ID: "Indonesia",
	TH: "Thailand",
	PH: "the Philippines",
	VN: "Vietnam",
	BN: "Brunei",
	KH: "Cambodia",
	LA: "Laos",
	MM: "Myanmar",
	TL: "Timor-Leste",
	US: "the US",
	GB: "the UK",
	AU: "Australia",
	IN: "India",
	JP: "Japan",
	KR: "South Korea",
	CN: "China",
	HK: "Hong Kong",
	TW: "Taiwan",
};

export function countryName(code: string): string {
	return COUNTRY_NAMES[code] ?? code;
}

function joinWords(words: string[]): string {
	if (words.length <= 1) {
		return words[0] ?? "";
	}
	return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

function isWorldwide(countries: string[]): boolean {
	return countries.length === 0 || countries.includes(WORLDWIDE);
}

/** "{countries}" in the body: every country of the campaign, in words. */
export function countriesPhrase(countries: string[]): string {
	return isWorldwide(countries)
		? "shoppers worldwide"
		: joinWords(countries.map(countryName));
}

/** "{country}" in the subject: short, one or two names, else "SG and 3 more". */
export function subjectCountry(countries: string[]): string {
	if (isWorldwide(countries)) {
		return "Worldwide";
	}
	const names = countries.map(countryName);
	if (names.length <= 2) {
		return joinWords(names);
	}
	return `${names[0]} and ${names.length - 1} more`;
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
	timeZone: "Asia/Singapore",
});

/** A campaign date as Singapore time, "12 Dec 2026". */
export function formatCampaignDate(date: Date): string {
	return DATE_FORMAT.format(date);
}

/** The name the greeting uses: the merchant's name, else its host. */
export function merchantLabel(contact: InviteContact): string {
	const name = contact.merchantName?.trim();
	if (name) {
		return name;
	}
	return merchantHost(contact) ?? "there";
}

/** Why an opted-in merchant gets campaign mail, per consent source. */
const CONSENT_REASONS: Record<MerchantConsentSource, string> = {
	deal_submitted: "You get this because you submitted a deal on Update Night.",
	listing_claimed:
		"You get this because you claimed your listing on Update Night.",
	slot_purchased:
		"You get this because you bought a featured spot on Update Night.",
	invite_checkbox:
		"You get this because you asked Update Night to invite you to future sales.",
};

function merchantHost(contact: InviteContact): string | null {
	try {
		return new URL(contact.merchantUrl).hostname.replace(WWW_RE, "");
	} catch {
		return null;
	}
}

/**
 * The "why you get this" line: the merchant's opt-in when it gave one,
 * else the public business address the invite went to.
 */
export function whyLine(contact: InviteContact): string {
	if (hasConsent(contact) && contact.consentSource) {
		return CONSENT_REASONS[contact.consentSource];
	}
	const host = merchantHost(contact);
	return host
		? `You get this because this address is listed publicly as the business contact of ${host}.`
		: "You get this because this address is listed publicly as a business contact.";
}

/** The one-click unsubscribe headers for an unsubscribe link. */
export function unsubscribeHeaders(
	unsubscribeUrl: string
): Record<string, string> {
	return {
		"List-Unsubscribe": `<${unsubscribeUrl}>`,
		"List-Unsubscribe-Post": ONE_CLICK_POST,
	};
}

function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

/** Subjects are one header line: no line breaks from a campaign name. */
function oneLine(value: string): string {
	return value.replace(WHITESPACE_RE, " ").trim();
}

export function renderSubject(
	kind: OutboundEmailKind,
	campaign: InviteCampaign
): string {
	const name = oneLine(campaign.name);
	const country = subjectCountry(campaign.countries);
	return kind === "invite"
		? `${ADV_PREFIX}List your ${name} deal on Update Night (${country})`
		: `${ADV_PREFIX}Reminder: list your ${name} deal on Update Night (${country})`;
}

interface BodyParts {
	featured: string;
	greeting: string;
	/** The paragraph before the form link, without it. */
	intro: string;
}

function bodyParts(
	kind: OutboundEmailKind,
	contact: InviteContact,
	campaign: InviteCampaign
): BodyParts {
	const merchant = merchantLabel(contact);
	const name = oneLine(campaign.name);
	const countries = countriesPhrase(campaign.countries);
	const start = formatCampaignDate(campaign.startsAt);
	const end = formatCampaignDate(campaign.endsAt);
	const price = FEATURED_PRICE_BY_KIND[contact.kind ?? DEFAULT_CONTACT_KIND];
	const intro =
		kind === "invite"
			? `Update Night is running a ${name} deals page for ${countries}, from ${start} to ${end}. Listing a deal is free. Add your discount here, it takes two minutes:`
			: `A reminder: Update Night's ${name} deals page for ${countries} runs from ${start} to ${end}. Listing a deal is free. Add your discount here, it takes two minutes:`;
	return {
		greeting: `Hi ${merchant} team,`,
		intro,
		featured: `Featured spots at the top of the page are also available from ${price}.`,
	};
}

/**
 * The invite (deals plan text) or the reminder (the same text with a
 * reminder opening; the plan has no separate reminder wording yet).
 */
export async function renderDealEmail(
	kind: OutboundEmailKind,
	contact: InviteContact,
	campaign: InviteCampaign,
	links: InviteLinks
): Promise<RenderedEmail> {
	const { formUrl, unsubscribeUrl, oneClickUnsubscribeUrl } = await links(
		contact,
		campaign
	);
	const parts = bodyParts(kind, contact, campaign);
	const why = whyLine(contact);
	const text = [
		parts.greeting,
		"",
		`${parts.intro} ${formUrl}`,
		"",
		parts.featured,
		"",
		why,
		"",
		SENDER_LINE,
		`Don't want these? Unsubscribe: ${unsubscribeUrl}`,
		"",
	].join("\n");
	const form = escapeHtml(formUrl);
	const unsubscribe = escapeHtml(unsubscribeUrl);
	const html = [
		"<!doctype html>",
		'<html><body style="font-family: sans-serif; line-height: 1.5;">',
		`<p>${escapeHtml(parts.greeting)}</p>`,
		`<p>${escapeHtml(parts.intro)} <a href="${form}">${form}</a></p>`,
		`<p>${escapeHtml(parts.featured)}</p>`,
		`<p>${escapeHtml(why)}</p>`,
		`<p>${escapeHtml(SENDER_LINE)}<br>Don't want these? Unsubscribe: <a href="${unsubscribe}">${unsubscribe}</a></p>`,
		"</body></html>",
		"",
	].join("\n");
	return {
		subject: renderSubject(kind, campaign),
		headers: unsubscribeHeaders(oneClickUnsubscribeUrl ?? unsubscribeUrl),
		text,
		html,
		templateVersion: TEMPLATE_VERSION,
	};
}
