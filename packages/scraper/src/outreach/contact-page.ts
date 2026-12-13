/**
 * Reads one public page of a project's own website for addresses we may
 * use (TARGETING sections 3 and 10): each address with the exact text
 * around it and the purpose the page gives it (contact, press or
 * partnerships). An address with no clear label, or labelled for support,
 * jobs, security, privacy or legal mail, has no purpose and is dropped.
 * Never security.txt, never code or package files, never GitHub.
 */
import { decodeCloudflareEmail } from "../bulk/deals-contact-rules.ts";
import { siteLinks } from "../bulk/deals-rules.ts";
import { decodeEntities, htmlToText } from "../bulk/page-text.ts";
import type { ContactPurpose } from "./types.ts";

const MAX_PAGE_TEXT = 200_000;
const CONTEXT_BEFORE = 160;
const CONTEXT_AFTER = 80;
const MAX_CONTACT_PAGES = 3;
const EMAIL_RE =
	/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}/g;
const MAILTO_LINK_RE =
	/<a\b[^>]*\bhref\s*=\s*["']?mailto:([^"'\s>?]+)[^>]*>([\s\S]*?)<\/a>/gi;
const CF_SPAN_RE =
	/<(?:span|a)\b[^>]*\bdata-cfemail\s*=\s*["']?([0-9a-f]+)[^>]*>[\s\S]*?<\/(?:span|a)>/gi;
const TAG_RE = /<[^>]+>/g;
const CURLY_SINGLE_RE = /[‘’]/g;
const CURLY_DOUBLE_RE = /[“”]/g;
const SPACE_RE = /\s+/g;
const TRAILING_SLASHES_RE = /\/+$/;
const CODE_PATH_RE =
	/(?:^|\/)(?:\.well-known|security\.txt|package\.json|composer\.json|[^/]+\.(?:js|mjs|json|xml|txt|toml|ya?ml|lock))$/i;

/** Labels in reading order; the nearest one before the address wins. */
const LABELS: [RegExp, ContactPurpose | null][] = [
	[/\b(?:press|media|journalists?|newsroom)\b/gi, "press"],
	[
		/\b(?:partner(?:s|ships?)?|business development|collaborat\w*|sponsor\w*)\b/gi,
		"partnerships",
	],
	[
		/\b(?:contact(?: us)?|get in touch|reach (?:us|out)|say hello|say hi|email us|write to us|drop us a (?:line|note)|general (?:questions|enquiries|inquiries)|questions\??|enquiries|inquiries|talk to us|email me|write to me)\b/gi,
		"contact",
	],
	[
		/\b(?:support|help ?desk|customer service|billing|security|vulnerabilit\w*|careers?|jobs?|hiring|apply|privacy|legal|gdpr|abuse|dmca)\b/gi,
		null,
	],
];

const PERSON_INVITE_RE =
	/\b(?:email me|write to me|reach me|drop me a (?:line|note)|contact me|get in touch with me)\b/i;
const FORBIDS_RE =
	/\bno (?:sales|marketing|solicitation)\b|\bno unsolicited\b|\bunsolicited (?:e-?mails?|messages?|offers?) (?:are|is|will be) not\b|\bdo not (?:send|email) (?:us )?(?:sales|marketing|unsolicited)\b|\bnot accept(?:ing)? unsolicited\b/i;

/** Contact, about, press and partnership pages: where addresses may come from. */
const CONTACT_PATH_RE =
	/^(?:contact|contact-us|contactus|about|about-us|company|team|press|media|newsroom|partners|partnerships|imprint|impressum)$/i;
const CONTACT_TEXT_RE =
	/^(?:contact(?: us)?|about(?: us)?|company|team|press|media|newsroom|partners|partnerships)$/i;

export interface FoundAddress {
	/** The exact page text around the address. */
	context: string;
	email: string;
	/** True when the page invites mail to this person ("email me"). */
	personInvited: boolean;
	/** Null: no clear label, or a label we may not use. */
	purpose: ContactPurpose | null;
}

/** True when the page says no sales, no marketing or no unsolicited mail. */
export function pageForbidsOutreach(text: string): boolean {
	return FORBIDS_RE.test(text);
}

/** True for paths that are code, package or security.txt files. */
export function isCodeOrSecurityPath(url: string): boolean {
	return CODE_PATH_RE.test(new URL(url).pathname);
}

function safeDecode(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

/** Mailto links and protected addresses written out as readable text. */
function expandAddresses(html: string): string {
	return html
		.replace(MAILTO_LINK_RE, (_match, href: string, label: string) => {
			const address = decodeEntities(safeDecode(href)).trim();
			const text = label.replace(TAG_RE, " ").replace(SPACE_RE, " ").trim();
			return text.includes(address) ? ` ${text} ` : ` ${text} ${address} `;
		})
		.replace(
			CF_SPAN_RE,
			(_match, hex: string) => ` ${decodeCloudflareEmail(hex) ?? ""} `
		);
}

function nearestLabel(before: string): ContactPurpose | null {
	let best: { at: number; purpose: ContactPurpose | null } | null = null;
	for (const [pattern, purpose] of LABELS) {
		for (const match of before.matchAll(pattern)) {
			if (best === null || match.index > best.at) {
				best = { at: match.index, purpose };
			}
		}
	}
	return best?.purpose ?? null;
}

/** Every address in a page's visible text, with its label and context. */
export function findAddresses(html: string): FoundAddress[] {
	const text = htmlToText(expandAddresses(html), MAX_PAGE_TEXT);
	const found = new Map<string, FoundAddress>();
	for (const match of text.matchAll(EMAIL_RE)) {
		const email = match[0].toLowerCase();
		if (found.has(email)) {
			continue;
		}
		const start = Math.max(0, match.index - CONTEXT_BEFORE);
		const end = Math.min(
			text.length,
			match.index + match[0].length + CONTEXT_AFTER
		);
		const before = text.slice(start, match.index);
		const context = text.slice(start, end).replace(SPACE_RE, " ").trim();
		found.set(email, {
			email,
			context,
			purpose: nearestLabel(before.slice(-CONTEXT_BEFORE)),
			personInvited: PERSON_INVITE_RE.test(context),
		});
	}
	return [...found.values()];
}

/** The page's visible text, for the exact-text re-check. */
export function pageText(html: string): string {
	return htmlToText(expandAddresses(html), MAX_PAGE_TEXT).replace(
		SPACE_RE,
		" "
	);
}

function comparable(text: string): string {
	return text
		.replace(CURLY_SINGLE_RE, "'")
		.replace(CURLY_DOUBLE_RE, '"')
		.replace(SPACE_RE, " ")
		.trim()
		.toLowerCase();
}

/**
 * True when `context` still appears on the page. Spaces, letter case and
 * curly quotes are evened out on both sides; the words must match.
 */
export function pageStillHas(html: string, context: string): boolean {
	const wanted = comparable(context);
	return wanted !== "" && comparable(pageText(html)).includes(wanted);
}

/** Contact, about, press and partnership pages a home page links to. */
export function contactPageLinks(html: string, pageUrl: string): string[] {
	const links = siteLinks(html, pageUrl).filter((link) => {
		const segments = new URL(link.url).pathname
			.replace(TRAILING_SLASHES_RE, "")
			.split("/")
			.filter(Boolean);
		const last = segments.length <= 2 ? segments.at(-1) : undefined;
		return (
			(last !== undefined && CONTACT_PATH_RE.test(last)) ||
			(segments.length > 0 && CONTACT_TEXT_RE.test(link.text.trim()))
		);
	});
	return [...new Set(links.map((link) => link.url))].slice(
		0,
		MAX_CONTACT_PAGES
	);
}
