/**
 * Which addresses outreach may write to (TARGETING sections 3 and 4) and
 * how addresses are kept: hashed for lookups, masked for logs and lists.
 * A full address is stored once, on its target, and never logged.
 */
import { createHash } from "node:crypto";
import { countryFromHost, registrableDomain } from "../bulk/deals-rules.ts";

const MAX_EMAIL_LENGTH = 254;
const MAX_LOCAL_LENGTH = 64;
const EMAIL_SYNTAX_RE =
	/^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const DOUBLE_DOT_RE = /\.\./;
const LOCAL_SPLIT_RE = /[+]/;

/** Role addresses published for the purpose we use (section 3). */
const ROLE_LOCALS = new Set([
	"contact",
	"hello",
	"hi",
	"info",
	"partners",
	"partnerships",
	"press",
	"team",
]);

/** Never written to, whatever the page says (section 3). */
const NEVER_LOCALS = new Set([
	"abuse",
	"billing",
	"bounce",
	"bounces",
	"careers",
	"compliance",
	"copyright",
	"dmca",
	"donotreply",
	"do-not-reply",
	"dpo",
	"gdpr",
	"help",
	"helpdesk",
	"hostmaster",
	"hr",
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
	"support",
	"talent",
	"unsubscribe",
	"webmaster",
]);

/** Free mail: never a company contact. */
const FREE_MAIL_DOMAINS = new Set([
	"126.com",
	"163.com",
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

/** Skipped entirely: prior consent needed even business to business. */
const SKIP_COUNTRIES = new Set(["AT", "DE"]);

/** EU, EEA and UK: role addresses only. */
const ROLE_ONLY_COUNTRIES = new Set([
	"BE",
	"BG",
	"CY",
	"CZ",
	"DK",
	"EE",
	"ES",
	"FI",
	"FR",
	"GB",
	"GR",
	"HR",
	"HU",
	"IE",
	"IS",
	"IT",
	"LI",
	"LT",
	"LU",
	"LV",
	"MT",
	"NL",
	"NO",
	"PL",
	"PT",
	"RO",
	"SE",
	"SI",
	"SK",
	"UK",
]);

export type AddressRejection =
	| "country-skipped"
	| "free-mail"
	| "invalid-syntax"
	| "named-person-eu"
	| "named-person-not-invited"
	| "never-use-local"
	| "other-domain";

/** Lower case and trimmed, the only form outreach stores and compares. */
export function normalizeEmail(email: string): string {
	return email.trim().toLowerCase();
}

/** The local part and domain of a normalized address. */
export function splitAddress(email: string): { domain: string; local: string } {
	const at = email.lastIndexOf("@");
	return { local: email.slice(0, at), domain: email.slice(at + 1) };
}

/** RFC-shaped and of sane length, without quoted or IP forms. */
export function isValidSyntax(email: string): boolean {
	const value = normalizeEmail(email);
	const { local } = splitAddress(value);
	return (
		value.length <= MAX_EMAIL_LENGTH &&
		local.length <= MAX_LOCAL_LENGTH &&
		!DOUBLE_DOT_RE.test(value) &&
		EMAIL_SYNTAX_RE.test(value)
	);
}

function baseLocal(local: string): string {
	return local.split(LOCAL_SPLIT_RE)[0] ?? local;
}

/** True for security@, support@, jobs@ and the rest of the never list. */
export function isNeverUseLocal(local: string): boolean {
	const base = baseLocal(local);
	for (const blocked of NEVER_LOCALS) {
		if (
			base === blocked ||
			base.startsWith(`${blocked}-`) ||
			base.startsWith(`${blocked}.`) ||
			base.startsWith(`${blocked}_`)
		) {
			return true;
		}
	}
	return false;
}

/** True for hello@, contact@, info@, team@, press@ and partners@. */
export function isRoleLocal(local: string): boolean {
	return ROLE_LOCALS.has(baseLocal(local));
}

/** The registrable domain of an address, for example acme.dev. */
export function emailDomain(email: string): string {
	return registrableDomain(splitAddress(normalizeEmail(email)).domain);
}

/** The country a site's host points at, from its country code TLD. */
export function siteCountry(host: string): string | null {
	return countryFromHost(host) ?? null;
}

/**
 * Why an address may not be used, or null when it may.
 * `site` is the project's own website host; the address must be on it.
 * `personInvited` is true when the page invites mail to that person
 * ("email me" or similar). `country` is the site's country, if known.
 */
export function addressRejection(input: {
	country: string | null;
	email: string;
	personInvited: boolean;
	site: string;
}): AddressRejection | null {
	const email = normalizeEmail(input.email);
	if (!isValidSyntax(email)) {
		return "invalid-syntax";
	}
	const { local, domain } = splitAddress(email);
	if (isNeverUseLocal(local)) {
		return "never-use-local";
	}
	if (FREE_MAIL_DOMAINS.has(domain)) {
		return "free-mail";
	}
	if (registrableDomain(domain) !== registrableDomain(input.site)) {
		return "other-domain";
	}
	const country = input.country?.toUpperCase() ?? null;
	if (country && SKIP_COUNTRIES.has(country)) {
		return "country-skipped";
	}
	if (isRoleLocal(local)) {
		return null;
	}
	if (country && ROLE_ONLY_COUNTRIES.has(country)) {
		return "named-person-eu";
	}
	return input.personInvited ? null : "named-person-not-invited";
}

/** SHA-256 of the normalized address: the lookup key for suppression. */
export function hashEmail(email: string): string {
	return createHash("sha256").update(normalizeEmail(email)).digest("hex");
}

/** The address for logs and lists: first letter of the local part only. */
export function maskEmail(email: string): string {
	const { local, domain } = splitAddress(normalizeEmail(email));
	if (!(local && domain)) {
		return "***";
	}
	return `${local.slice(0, 1)}***@${domain}`;
}

const EMAIL_IN_TEXT_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** Masks every address in a text, so logs and stored replies hold none in full. */
export function maskAddresses(value: string): string {
	return value.replace(EMAIL_IN_TEXT_RE, (match) => maskEmail(match));
}
