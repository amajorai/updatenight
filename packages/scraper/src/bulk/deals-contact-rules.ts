/**
 * Which address of a merchant may be stored as its deals contact. Only
 * public business addresses from the merchant's own site (contact or about
 * page, footer, mailto links) or its public GitHub organisation profile.
 * Never security.txt, never role addresses for security, privacy or legal
 * mail, never addresses that look personal, never a bought list.
 *
 * A stored contact has no consent: it was found, not given. It must never
 * be routed to the opted-in mail provider (deals contract, email rules).
 */
import { registrableDomain, siteLinks } from "./deals-rules.ts";
import { decodeEntities } from "./page-text.ts";

const MAX_CONTACT_PAGES = 2;
const MAX_EMAIL_LENGTH = 254;
const MAX_LOCAL_LENGTH = 64;
const HEX_RADIX = 16;
const BYTE_LIMIT = 256;
const CF_BYTE_CHARS = 2;
const MIN_BRAND_TOKEN = 3;

const EMAIL_RE =
	/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}/g;
const MAILTO_RE = /\bhref\s*=\s*["']?mailto:([^"'\s>?]+)/gi;
const CF_EMAIL_RE = /\bdata-cfemail\s*=\s*["']?([0-9a-f]+)/gi;
const CF_HREF_RE = /\/cdn-cgi\/l\/email-protection#([0-9a-f]+)/gi;
const CONTACT_PATH_RE =
	/^(?:contact|contact-us|contactus|about|about-us|company|imprint|impressum)$/i;
const CONTACT_TEXT_RE = /^(?:contact(?:\s+us)?|about(?:\s+us)?|company)$/i;
const TRAILING_SLASHES_RE = /\/+$/;
const NON_ALNUM_RE = /[^a-z0-9]/g;
const SECURITY_TXT_RE = /security\.txt/i;
const FILE_TLD_RE =
	/^(?:png|jpe?g|gif|svg|webp|avif|ico|css|js|mjs|json|xml)$/i;
const HEX_LOCAL_RE = /^[0-9a-f]{16,}$/i;

/** Addresses that reach a team or a function, not a person. */
const ROLE_LOCALS = [
	"partners",
	"partnerships",
	"partner",
	"sales",
	"business",
	"bd",
	"marketing",
	"deals",
	"growth",
	"hello",
	"hi",
	"hey",
	"contact",
	"contactus",
	"info",
	"enquiries",
	"inquiries",
	"team",
	"office",
	"general",
	"press",
	"media",
	"support",
	"help",
] as const;

/** Role addresses that are never a deals contact. */
const BLOCKED_LOCALS = new Set([
	"abuse",
	"accounts-payable",
	"billing",
	"bounce",
	"bounces",
	"careers",
	"copyright",
	"dmca",
	"donotreply",
	"do-not-reply",
	"dpo",
	"gdpr",
	"hostmaster",
	"hr",
	"invoices",
	"jobs",
	"legal",
	"mailer-daemon",
	"no-reply",
	"noreply",
	"postmaster",
	"privacy",
	"recruiting",
	"root",
	"security",
	"talent",
	"unsubscribe",
	"webmaster",
]);

/** Free mail domains: an address there may belong to a person. */
const FREE_MAIL_DOMAINS = new Set([
	"163.com",
	"126.com",
	"aol.com",
	"fastmail.com",
	"gmail.com",
	"gmx.com",
	"gmx.de",
	"gmx.net",
	"googlemail.com",
	"hey.com",
	"hotmail.com",
	"icloud.com",
	"live.com",
	"mac.com",
	"mail.com",
	"me.com",
	"msn.com",
	"outlook.com",
	"pm.me",
	"proton.me",
	"protonmail.com",
	"qq.com",
	"tutanota.com",
	"yahoo.com",
	"yandex.com",
	"yandex.ru",
	"zoho.com",
]);

/** Domains of placeholders and of tools that put addresses in page code. */
const IGNORED_DOMAINS = new Set([
	"domain.com",
	"email.com",
	"example.com",
	"example.net",
	"example.org",
	"sentry.io",
	"wixpress.com",
	"yourcompany.com",
	"yourdomain.com",
]);

export interface ContactMerchant {
	/** The merchant's own host, for example acme.dev. */
	host: string;
	name: string;
}

export interface FoundEmail {
	email: string;
	/** The public page the address was found on. */
	source: string;
}

export type EmailRejection =
	| "blocked-role"
	| "free-mail"
	| "invalid"
	| "other-domain"
	| "personal"
	| "placeholder";

/** Contact and about pages a home page links to, at most two. */
export function discoverContactLinks(html: string, pageUrl: string): string[] {
	return siteLinks(html, pageUrl)
		.filter((link) => {
			const segments = new URL(link.url).pathname
				.replace(TRAILING_SLASHES_RE, "")
				.split("/")
				.filter(Boolean);
			const segment = segments.length === 1 ? segments[0] : undefined;
			return (
				(segment !== undefined && CONTACT_PATH_RE.test(segment)) ||
				(segments.length > 0 && CONTACT_TEXT_RE.test(link.text))
			);
		})
		.slice(0, MAX_CONTACT_PAGES)
		.map((link) => link.url);
}

/** Exclusive or of two bytes, without bitwise operators. */
export function xorByte(a: number, b: number): number {
	let result = 0;
	for (let bit = 1; bit < BYTE_LIMIT; bit *= 2) {
		if (Math.floor(a / bit) % 2 !== Math.floor(b / bit) % 2) {
			result += bit;
		}
	}
	return result;
}

/** An address hidden by Cloudflare email protection, decoded. */
export function decodeCloudflareEmail(hex: string): string | undefined {
	if (hex.length < CF_BYTE_CHARS * 2 || hex.length % CF_BYTE_CHARS !== 0) {
		return;
	}
	const key = Number.parseInt(hex.slice(0, CF_BYTE_CHARS), HEX_RADIX);
	let decoded = "";
	for (let i = CF_BYTE_CHARS; i < hex.length; i += CF_BYTE_CHARS) {
		const byte = Number.parseInt(hex.slice(i, i + CF_BYTE_CHARS), HEX_RADIX);
		decoded += String.fromCharCode(xorByte(byte, key));
	}
	return decoded.includes("@") ? decoded : undefined;
}

function safeDecodeUri(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

/** Every address on a page: mailto links, page text, protected links. */
export function extractEmails(html: string): string[] {
	const found = new Set<string>();
	const add = (value: string | undefined) => {
		for (const match of (value ?? "").matchAll(EMAIL_RE)) {
			found.add(match[0].toLowerCase());
		}
	};
	for (const match of html.matchAll(MAILTO_RE)) {
		add(safeDecodeUri(decodeEntities(match[1] ?? "")));
	}
	for (const re of [CF_EMAIL_RE, CF_HREF_RE]) {
		for (const match of html.matchAll(re)) {
			add(decodeCloudflareEmail(match[1] ?? ""));
		}
	}
	add(decodeEntities(html));
	return [...found];
}

function brandToken(name: string): string {
	return name.toLowerCase().replace(NON_ALNUM_RE, "");
}

function hasBrandToken(local: string, merchant: ContactMerchant): boolean {
	const token = brandToken(merchant.name);
	const siteToken = registrableDomain(merchant.host).split(".")[0] ?? "";
	const plainLocal = local.replace(NON_ALNUM_RE, "");
	return [token, siteToken].some(
		(value) => value.length >= MIN_BRAND_TOKEN && plainLocal.includes(value)
	);
}

function isRoleLocal(local: string): boolean {
	const base = local.split("+")[0] ?? local;
	return ROLE_LOCALS.some(
		(role) =>
			base === role ||
			base.startsWith(`${role}-`) ||
			base.startsWith(`${role}.`)
	);
}

function isBlockedLocal(local: string): boolean {
	const base = local.split("+")[0] ?? local;
	return [...BLOCKED_LOCALS].some(
		(blocked) =>
			base === blocked ||
			base.startsWith(`${blocked}-`) ||
			base.startsWith(`${blocked}.`)
	);
}

function splitEmail(
	email: string
): { domain: string; local: string } | undefined {
	const at = email.lastIndexOf("@");
	const local = email.slice(0, at);
	const domain = email.slice(at + 1);
	const tld = domain.split(".").at(-1) ?? "";
	if (
		at <= 0 ||
		email.length > MAX_EMAIL_LENGTH ||
		local.length > MAX_LOCAL_LENGTH ||
		FILE_TLD_RE.test(tld) ||
		HEX_LOCAL_RE.test(local)
	) {
		return;
	}
	return { domain, local };
}

/**
 * Why an address may not be a merchant's deals contact, or undefined when
 * it may. On the merchant's own domain only role addresses (hello, sales,
 * partners ...) or ones with the brand name pass; a name like jane.doe is
 * personal. A free mail address passes only with the brand name in it.
 */
export function emailRejection(
	email: string,
	merchant: ContactMerchant
): EmailRejection | undefined {
	const parts = splitEmail(email.trim().toLowerCase());
	if (!parts) {
		return "invalid";
	}
	const { domain, local } = parts;
	if (IGNORED_DOMAINS.has(registrableDomain(domain))) {
		return "placeholder";
	}
	if (isBlockedLocal(local)) {
		return "blocked-role";
	}
	if (FREE_MAIL_DOMAINS.has(domain)) {
		return hasBrandToken(local, merchant) ? undefined : "free-mail";
	}
	if (registrableDomain(domain) !== registrableDomain(merchant.host)) {
		return "other-domain";
	}
	if (isRoleLocal(local) || hasBrandToken(local, merchant)) {
		return;
	}
	return "personal";
}

function rank(email: string): number {
	const local = email.split("@")[0] ?? "";
	const index = ROLE_LOCALS.findIndex(
		(role) => local === role || local.startsWith(role)
	);
	return index === -1 ? ROLE_LOCALS.length : index;
}

/**
 * The best business address of a merchant among the found ones: allowed
 * by `emailRejection`, partners and sales before hello and support.
 */
export function pickBusinessEmail(
	found: readonly FoundEmail[],
	merchant: ContactMerchant
): FoundEmail | undefined {
	const allowed = found
		.filter((item) => !SECURITY_TXT_RE.test(item.source))
		.map((item) => ({ ...item, email: item.email.trim().toLowerCase() }))
		.filter((item) => emailRejection(item.email, merchant) === undefined);
	allowed.sort((a, b) => rank(a.email) - rank(b.email));
	return allowed[0];
}
