/**
 * The rules of the merchant deal form, kept pure so they are tested without
 * a database. The server decides everything that matters: the merchant and
 * the campaign come from the signed link, never from the request body, and
 * the body only supplies the deal's own texts, countries, dates and link.
 */
import { DEAL_CHECKOUT_DOMAINS, DEAL_FORM_LIMITS } from "@updatenight/config";
import {
	DEAL_COUNTRY_PATTERN,
	DEAL_KINDS,
	type DealKind,
	WORLDWIDE,
} from "@updatenight/types/deals";
import { z } from "zod";

/** A form value that cannot be stored; `field` names the input. */
export class DealFormError extends Error {
	readonly field: string;
	constructor(field: string, message: string) {
		super(message);
		this.name = "DealFormError";
		this.field = field;
	}
}

/** The campaign of a form link, as the rules need it. */
export interface FormCampaign {
	_id: string;
	countries: string[];
	endsAt: Date;
	kinds: DealKind[];
	name: string;
	slug: string;
	startsAt: Date;
	status: string;
}

/** The merchant of a form link, from the stored contact. */
export interface FormMerchant {
	name: string;
	url: string;
}

const WWW_RE = /^www\./;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const WHITESPACE_RE = /\s+/g;
const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9 _.%+#-]*$/;
// A full timestamp with its zone, as Date.prototype.toISOString writes it.
const ISO_INSTANT_RE =
	/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const FIRST_PRINTABLE = 32;
const DELETE_CHAR = 127;
// Tab, line feed and carriage return: pasted text has them, and they are
// turned into one space.
const SPACING_CODES = new Set([9, 10, 13]);

/** True for a control character other than spacing (an escape, a NUL). */
export function hasControlCharacter(value: string): boolean {
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (SPACING_CODES.has(code)) {
			continue;
		}
		if (code < FIRST_PRINTABLE || code === DELETE_CHAR) {
			return true;
		}
	}
	return false;
}

/**
 * What the body of a submit may hold. Unknown keys are dropped, so a
 * merchant name, merchant URL, campaign, status, source or featured tier
 * in the body changes nothing.
 */
export const dealFormInput = z.object({
	headline: z
		.string()
		.trim()
		.min(DEAL_FORM_LIMITS.headlineMin, "Describe the deal in a few words")
		.max(DEAL_FORM_LIMITS.headlineMax, "The headline is too long"),
	discountPercent: z
		.number()
		.int("Use a whole number")
		.min(1, "The discount must be at least 1%")
		.max(100, "The discount can be at most 100%")
		.nullish(),
	code: z
		.string()
		.trim()
		.max(DEAL_FORM_LIMITS.codeMax, "The code is too long")
		.nullish(),
	countries: z
		.array(z.string().trim().max(8))
		.min(1, "Pick at least one country")
		.max(DEAL_FORM_LIMITS.countriesMax, "Too many countries"),
	startsAt: z.string().trim().max(40).nullish(),
	endsAt: z.string().trim().max(40).nullish(),
	dealUrl: z
		.string()
		.trim()
		.min(1, "Enter the link to the deal")
		.max(DEAL_FORM_LIMITS.urlMax, "The link is too long"),
	kind: z.enum(DEAL_KINDS).nullish(),
	inviteMe: z.boolean().nullish(),
});

export type DealFormBody = z.infer<typeof dealFormInput>;

/** The first problem of each field of a body that failed dealFormInput. */
export function formIssues(error: z.ZodError): Record<string, string> {
	const fields: Record<string, string> = {};
	for (const issue of error.issues) {
		const field = String(issue.path[0] ?? "form");
		fields[field] ??= issue.message;
	}
	return fields;
}

/** The host of a web address without a leading "www.", or null. */
export function siteHost(url: string): string | null {
	if (!URL.canParse(url)) {
		return null;
	}
	const host = new URL(url).hostname.toLowerCase().replace(WWW_RE, "");
	return host || null;
}

function sameOrSubdomain(host: string, domain: string): boolean {
	return host === domain || host.endsWith(`.${domain}`);
}

/**
 * Why a deal link is refused, or null when it may be stored. A link must be
 * https, name a domain (no address, no port, no user name), and sit on the
 * merchant's own domain or on a known checkout site. "Own domain" is the
 * host of the stored merchant URL and its subdomains, so a look-alike such
 * as `acme.com.example.net` or `notacme.com` does not pass for `acme.com`.
 */
export function dealUrlProblem(
	dealUrl: string,
	merchantUrl: string
): string | null {
	const value = dealUrl.trim();
	if (value.length > DEAL_FORM_LIMITS.urlMax || !URL.canParse(value)) {
		return "Enter the full link, starting with https://";
	}
	const url = new URL(value);
	if (url.protocol !== "https:") {
		return "The link must start with https://";
	}
	if (url.username || url.password) {
		return "The link must not hold a user name or password";
	}
	if (url.port) {
		return "The link must not name a port";
	}
	const host = url.hostname.toLowerCase();
	if (host.startsWith("[") || IPV4_RE.test(host) || !host.includes(".")) {
		return "The link must use a domain name";
	}
	const merchant = siteHost(merchantUrl);
	if (merchant && sameOrSubdomain(host.replace(WWW_RE, ""), merchant)) {
		return null;
	}
	if (DEAL_CHECKOUT_DOMAINS.some((domain) => sameOrSubdomain(host, domain))) {
		return null;
	}
	return merchant
		? `The link must be on ${merchant} or on a known checkout site`
		: "The link must be on your own domain or on a known checkout site";
}

function instant(field: string, value: string): Date {
	const time = ISO_INSTANT_RE.test(value) ? Date.parse(value) : Number.NaN;
	if (Number.isNaN(time)) {
		throw new DealFormError(field, "Enter a valid date and time");
	}
	return new Date(time);
}

/**
 * The deal's window. Dates that are left out mean the whole campaign; dates
 * that are given must lie inside the campaign and be in order.
 */
export function formWindow(
	campaign: FormCampaign,
	startsAt?: string | null,
	endsAt?: string | null
): { endsAt: Date; startsAt: Date } {
	const start = startsAt ? instant("startsAt", startsAt) : campaign.startsAt;
	const end = endsAt ? instant("endsAt", endsAt) : campaign.endsAt;
	if (start.getTime() < campaign.startsAt.getTime()) {
		throw new DealFormError(
			"startsAt",
			"The deal cannot start before the campaign"
		);
	}
	if (end.getTime() > campaign.endsAt.getTime()) {
		throw new DealFormError("endsAt", "The deal cannot end after the campaign");
	}
	if (end.getTime() <= start.getTime()) {
		throw new DealFormError("endsAt", "The end must be after the start");
	}
	return { startsAt: start, endsAt: end };
}

/** True when the campaign is for every country. */
export function isWorldwideCampaign(campaign: FormCampaign): boolean {
	return (
		campaign.countries.length === 0 || campaign.countries.includes(WORLDWIDE)
	);
}

/**
 * The deal's countries: upper case, no repeats, "WW" alone when the deal is
 * worldwide. A campaign for named countries takes those countries and
 * worldwide deals; a worldwide campaign takes any country.
 */
export function formCountries(
	campaign: FormCampaign,
	countries: readonly string[]
): string[] {
	const codes = [
		...new Set(countries.map((code) => code.trim().toUpperCase())),
	].filter(Boolean);
	if (codes.length === 0) {
		throw new DealFormError("countries", "Pick at least one country");
	}
	for (const code of codes) {
		if (!DEAL_COUNTRY_PATTERN.test(code)) {
			throw new DealFormError(
				"countries",
				`"${code.slice(0, 8)}" is not a country code`
			);
		}
	}
	if (codes.includes(WORLDWIDE)) {
		return [WORLDWIDE];
	}
	if (!isWorldwideCampaign(campaign)) {
		const outside = codes.find((code) => !campaign.countries.includes(code));
		if (outside) {
			throw new DealFormError(
				"countries",
				`${campaign.name} does not run in ${outside}`
			);
		}
	}
	return codes;
}

/** The deal's kind: the campaign's only kind, or the one that was picked. */
export function formKind(
	campaign: FormCampaign,
	requested?: DealKind | null
): DealKind {
	const kinds = campaign.kinds.length > 0 ? campaign.kinds : [...DEAL_KINDS];
	if (requested) {
		if (!kinds.includes(requested)) {
			throw new DealFormError(
				"kind",
				`${campaign.name} does not take ${requested} deals`
			);
		}
		return requested;
	}
	const [only] = kinds;
	if (kinds.length === 1 && only) {
		return only;
	}
	throw new DealFormError("kind", "Choose software or shop");
}

function formHeadline(value: string): string {
	if (hasControlCharacter(value)) {
		throw new DealFormError("headline", "Use plain text on one line");
	}
	const headline = value.replace(WHITESPACE_RE, " ").trim();
	if (headline.length < DEAL_FORM_LIMITS.headlineMin) {
		throw new DealFormError("headline", "Describe the deal in a few words");
	}
	return headline;
}

function formCode(value?: string | null): string | undefined {
	const code = value?.trim();
	if (!code) {
		return;
	}
	if (!CODE_RE.test(code)) {
		throw new DealFormError(
			"code",
			"A code holds letters, digits, spaces and . _ % + # - only"
		);
	}
	return code;
}

/** True while the campaign still takes deals from the form. */
export function campaignTakesDeals(campaign: FormCampaign, now: Date): boolean {
	return (
		campaign.status !== "closed" && now.getTime() < campaign.endsAt.getTime()
	);
}

/** The input createDeal gets for a form submit, source "owner" or "member". */
export interface OwnerDealInput {
	campaignId: string;
	code?: string;
	countries: string[];
	dealUrl: string;
	discountPercent?: number;
	endsAt: Date;
	headline: string;
	kind: DealKind;
	merchantName: string;
	merchantUrl: string;
	startsAt: Date;
}

/**
 * Turns a parsed form body into the deal to create. The merchant and the
 * campaign are the ones of the signed link. Throws a DealFormError that
 * names the first field that is wrong.
 */
export function buildOwnerDeal(
	body: DealFormBody,
	campaign: FormCampaign,
	merchant: FormMerchant
): OwnerDealInput {
	const headline = formHeadline(body.headline);
	const code = formCode(body.code);
	const countries = formCountries(campaign, body.countries);
	const kind = formKind(campaign, body.kind);
	const window = formWindow(campaign, body.startsAt, body.endsAt);
	const problem = dealUrlProblem(body.dealUrl, merchant.url);
	if (problem) {
		throw new DealFormError("dealUrl", problem);
	}
	return {
		campaignId: campaign._id,
		merchantName: merchant.name,
		merchantUrl: merchant.url,
		kind,
		countries,
		headline,
		...(body.discountPercent ? { discountPercent: body.discountPercent } : {}),
		...(code ? { code } : {}),
		dealUrl: new URL(body.dealUrl.trim()).toString(),
		...window,
	};
}

const MASK = "***";

/** "deals@acme.com" as "d***@acme.com", for the unsubscribe page. */
export function maskEmail(email: string): string {
	const at = email.lastIndexOf("@");
	if (at <= 0) {
		return MASK;
	}
	return `${email.slice(0, 1)}${MASK}${email.slice(at)}`;
}
