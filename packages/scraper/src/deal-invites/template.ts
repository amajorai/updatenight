/**
 * The invite and reminder emails, from the deals plan's template text.
 * Bump TEMPLATE_VERSION on every change of the wording: each OutboundEmail
 * row records the version it was rendered with, and the owner approves a
 * version before anything sends.
 *
 * The form and unsubscribe links come from an injected InviteLinks
 * function. The signed tokens behind them belong to the send path
 * (deals-owner), so nothing here builds a token.
 */
import { type OutboundEmailKind, WORLDWIDE } from "@updatenight/types/deals";
import {
	DEFAULT_CONTACT_KIND,
	FEATURED_PRICE_BY_KIND,
	SENDER_LINE,
} from "./config.ts";
import type { InviteCampaign, InviteContact } from "./store.ts";

const WWW_RE = /^www\./;
const WHITESPACE_RE = /\s+/g;

export const TEMPLATE_VERSION = "deal-invite-2026-11-29.1";

/** The Spam Control Act label every subject starts with. */
export const ADV_PREFIX = "<ADV> ";

export interface InviteLinkSet {
	formUrl: string;
	unsubscribeUrl: string;
}

/** Builds the owner form and unsubscribe links of one contact. */
export type InviteLinks = (
	contact: InviteContact,
	campaign: InviteCampaign
) => InviteLinkSet | Promise<InviteLinkSet>;

export interface RenderedEmail {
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
	try {
		return new URL(contact.merchantUrl).hostname.replace(WWW_RE, "");
	} catch {
		return "there";
	}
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
	const { formUrl, unsubscribeUrl } = await links(contact, campaign);
	const parts = bodyParts(kind, contact, campaign);
	const text = [
		parts.greeting,
		"",
		`${parts.intro} ${formUrl}`,
		"",
		parts.featured,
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
		`<p>${escapeHtml(SENDER_LINE)}<br>Don't want these? Unsubscribe: <a href="${unsubscribe}">${unsubscribe}</a></p>`,
		"</body></html>",
		"",
	].join("\n");
	return {
		subject: renderSubject(kind, campaign),
		text,
		html,
		templateVersion: TEMPLATE_VERSION,
	};
}
