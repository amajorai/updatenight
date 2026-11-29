/**
 * Rules of the deals stage, without network or database: which links of a
 * merchant's home page lead to pricing, deal and blog pages, whether a page
 * shows an active deal for a campaign, and which countries a deal is for.
 * The AI step only sees pages these rules call a deal.
 */
import { decodeEntities } from "./page-text.ts";

/** The country value of a deal that is valid in every country. */
export const WORLDWIDE_COUNTRY = "WW";
export const SEA_COUNTRY_CODES = [
	"SG",
	"MY",
	"ID",
	"TH",
	"PH",
	"VN",
	"BN",
	"KH",
	"LA",
	"MM",
	"TL",
] as const;

const MAX_EVIDENCE = 8;
const MAX_EVIDENCE_CHARS = 240;
const MAX_DISCOUNT = 99;
const MIN_CODE_LENGTH = 3;
const MAX_CODE_LENGTH = 24;
const MAX_BLOG_POSTS = 2;
const MAX_HEADLINE_CHARS = 160;
const HALF_YEAR_MS = 183 * 86_400_000;
const NOVEMBER = 10;
const DECEMBER = 11;
const COUNTRY_TLD_LENGTH = 2;
const LAST_SECOND = 59;
const LAST_HOUR = 23;
const MAX_DAY = 31;

const TRAILING_DOT_RE = /\.$/;
const ANCHOR_RE =
	/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
const TAG_RE = /<[^>]+>/g;
const SPACE_RE = /\s+/g;
const SENTENCE_SPLIT_RE = /\n+|(?<=[.!?])\s+/;
const TRAILING_SLASHES_RE = /\/+$/;

export type CampaignFamily =
	| "bfcm"
	| "cny"
	| "double-eleven"
	| "double-twelve"
	| "gss"
	| "year-end";

/** Words that name a sale campaign, by campaign. */
const FAMILY_PATTERNS: ReadonlyArray<{ family: CampaignFamily; re: RegExp }> = [
	{
		family: "bfcm",
		re: /\b(?:black\s+friday|cyber\s+monday|cyber\s+week|bfcm)\b/i,
	},
	{
		family: "double-twelve",
		re: /(?<![\d.])12\.12(?!\.?\d)|\bdouble\s+(?:twelve|12)\b|\b1212\s+sale\b/i,
	},
	{
		family: "double-eleven",
		re: /(?<![\d.])11\.11(?!\.?\d)|\bdouble\s+(?:eleven|11)\b|\bsingles'?\s+day\b/i,
	},
	{
		family: "year-end",
		re: /\b(?:year[-\s]end|end[-\s]of[-\s](?:the[-\s])?year|(?:holiday|christmas|xmas|new\s+year)\s+(?:sale|deals?|offers?|specials?|discounts?|promo(?:tion)?s?))\b/i,
	},
	{ family: "cny", re: /\b(?:chinese|lunar)\s+new\s+year\b/i },
	{ family: "gss", re: /\bgreat\s+singapore\s+sale\b/i },
];

/** Campaign slug or name words, to the family they belong to. */
const CAMPAIGN_NAME_FAMILIES: ReadonlyArray<{
	family: CampaignFamily;
	re: RegExp;
}> = [
	{ family: "double-twelve", re: /12[.-]12|double[-\s]twelve/i },
	{ family: "double-eleven", re: /11[.-]11|singles/i },
	{ family: "bfcm", re: /bfcm|black[-\s]friday|cyber[-\s]monday/i },
	{ family: "cny", re: /\bcny\b|chinese[-\s]new[-\s]year|lunar/i },
	{ family: "gss", re: /\bgss\b|great[-\s]singapore/i },
	{ family: "year-end", re: /year[-\s]end|holiday|christmas/i },
];

const ALL_FAMILIES: readonly CampaignFamily[] = FAMILY_PATTERNS.map(
	(pattern) => pattern.family
);

const SALE_RE =
	/\b(?:sale|deals?|offers?|promo(?:tion)?|discount(?:ed)?|limited[-\s]time|flash\s+sale|special\s+offer)\b/i;

/**
 * A percent in a sentence that is about yearly billing or a standing
 * programme (students, non-profits) is not a campaign deal, unless the same
 * sentence names a campaign.
 */
const STANDING_DISCOUNT_RE =
	/\b(?:annual(?:ly)?|yearly|per\s+year|billed\s+(?:annually|yearly)|students?|education(?:al)?|non-?profits?|teachers?|academic|ngos?|startup\s+program(?:me)?|open[-\s]source\s+(?:projects?|maintainers?))\b|\/\s?(?:yr|year)\b/i;

const PERCENT_RES: readonly RegExp[] = [
	/\b(\d{1,2})\s?%\s?(?:off|discount)\b/gi,
	/\bsave\s+(?:up\s+to\s+)?(\d{1,2})\s?%/gi,
	/\b(\d{1,2})\s?percent\s+off\b/gi,
	/\b(?:discount|get|take|enjoy|extra)\s+(?:of\s+)?(?:up\s+to\s+)?(\d{1,2})\s?%/gi,
];

const CODE_RES: readonly RegExp[] = [
	/\b(?:promo|coupon|discount|voucher|offer)\s*code\s*[:-]?\s*["'“‘]?([A-Za-z0-9][\w-]{2,23})/gi,
	/\b(?:use|with|enter|apply|redeem)\s+(?:the\s+)?(?:code|coupon)\s*[:-]?\s*["'“‘]?([A-Za-z0-9][\w-]{2,23})/gi,
	/\bcode\s*:\s*["'“‘]?([A-Z0-9][A-Z0-9_-]{2,23})\b/g,
];
const UPPER_LETTER_RE = /[A-Z]/;
const CODE_STOP_WORDS = new Set([
	"AND",
	"ANY",
	"APPLIED",
	"AT",
	"BELOW",
	"CHECKOUT",
	"CODE",
	"FOR",
	"HERE",
	"NOW",
	"THE",
	"THIS",
	"YOUR",
]);

const MONTH_NAMES = [
	"january",
	"february",
	"march",
	"april",
	"may",
	"june",
	"july",
	"august",
	"september",
	"october",
	"november",
	"december",
] as const;

const END_DATE_RE =
	/\b(?:ends?|ending|until|till|through|thru|expires?|expiring|deadline|valid\s+(?:until|till|through|thru))\b[\s:]*(?:on\s+)?(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+)?(?:(\d{4})-(\d{2})-(\d{2})|([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?|(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\.?(?:,?\s+(\d{4}))?)/gi;

/** A local currency in a price, and the one country that uses it. */
const CURRENCY_PATTERNS: ReadonlyArray<{ country: string; re: RegExp }> = [
	{ country: "SG", re: /\bS\$\s?\d|\bSGD\b/ },
	{ country: "MY", re: /\bRM\s?\d|\bMYR\b/ },
	{ country: "ID", re: /\bRp\.?\s?\d|\bIDR\b/ },
	{ country: "TH", re: /฿\s?\d|\bTHB\b/ },
	{ country: "PH", re: /₱\s?\d|\bPHP\s?\d{1,3}(?:,\d{3})+/ },
	{ country: "VN", re: /\d\s?₫|₫\s?\d|\bVND\b/ },
	{ country: "IN", re: /₹\s?\d|\bINR\b/ },
	{ country: "GB", re: /£\s?\d|\bGBP\b/ },
	{ country: "AU", re: /\bA\$\s?\d|\bAUD\b/ },
	{ country: "CA", re: /\bC\$\s?\d|\bCAD\b/ },
	{ country: "NZ", re: /\bNZ\$\s?\d|\bNZD\b/ },
	{ country: "HK", re: /\bHK\$\s?\d|\bHKD\b/ },
	{ country: "JP", re: /\bJPY\b/ },
	{ country: "KR", re: /₩\s?\d|\bKRW\b/ },
	{ country: "BR", re: /\bR\$\s?\d|\bBRL\b/ },
];

const VALID_IN_RE =
	/\b(?:valid|available|applies|applicable|offered|eligible|only)\s+(?:only\s+)?(?:in|to\s+(?:customers|users|residents|buyers)\s+in|for\s+(?:customers|users|residents|buyers)\s+(?:in|from|of))\s+((?:the\s+)?[A-Z][\w.-]*(?:(?:,\s*|\s+and\s+|\s*&\s*|\s+)(?:the\s+)?[A-Z][\w.-]*){0,10})/g;
const WORLDWIDE_RE =
	/\b(?:valid|available|applies)\s+(?:worldwide|globally|everywhere|in\s+all\s+countries)\b/i;

/** Country names a "valid in" text may use, to ISO 3166 alpha-2 codes. */
const COUNTRY_NAME_PATTERNS: ReadonlyArray<{
	codes: readonly string[];
	re: RegExp;
}> = [
	{ codes: SEA_COUNTRY_CODES, re: /\b(?:south[-\s]?east\s+asia|sea)\b/i },
	{ codes: ["SG"], re: /\bsingapore\b/i },
	{ codes: ["MY"], re: /\bmalaysia\b/i },
	{ codes: ["ID"], re: /\bindonesia\b/i },
	{ codes: ["TH"], re: /\bthailand\b/i },
	{ codes: ["PH"], re: /\bphilippines\b/i },
	{ codes: ["VN"], re: /\bviet\s?nam\b/i },
	{ codes: ["BN"], re: /\bbrunei\b/i },
	{ codes: ["KH"], re: /\bcambodia\b/i },
	{ codes: ["MM"], re: /\bmyanmar\b/i },
	{ codes: ["US"], re: /\bunited\s+states\b|\bUSA?\b|\bU\.S\.(?:A\.)?/ },
	{ codes: ["GB"], re: /\bunited\s+kingdom\b|\bUK\b|\bgreat\s+britain\b/i },
	{ codes: ["CA"], re: /\bcanada\b/i },
	{ codes: ["AU"], re: /\baustralia\b/i },
	{ codes: ["NZ"], re: /\bnew\s+zealand\b/i },
	{ codes: ["IN"], re: /\bindia\b/i },
	{ codes: ["JP"], re: /\bjapan\b/i },
	{ codes: ["KR"], re: /\bsouth\s+korea\b|\bkorea\b/i },
	{ codes: ["HK"], re: /\bhong\s+kong\b/i },
	{ codes: ["TW"], re: /\btaiwan\b/i },
	{ codes: ["CN"], re: /\bchina\b/i },
	{ codes: ["DE"], re: /\bgermany\b/i },
	{ codes: ["FR"], re: /\bfrance\b/i },
	{ codes: ["BR"], re: /\bbrazil\b/i },
];

/**
 * Two-letter top level domains that tech companies use for their sound, not
 * their country (.io, .ai, .co, .so ...). They say nothing about a market.
 */
const VANITY_COUNTRY_TLDS = new Set([
	"ac",
	"ai",
	"am",
	"cc",
	"cf",
	"co",
	"cx",
	"eu",
	"fm",
	"ga",
	"gd",
	"gg",
	"gl",
	"gq",
	"im",
	"io",
	"is",
	"la",
	"lc",
	"ly",
	"md",
	"me",
	"ml",
	"ms",
	"nu",
	"pw",
	"re",
	"rs",
	"sh",
	"so",
	"st",
	"tk",
	"to",
	"tv",
	"vc",
	"ws",
]);
const COUNTRY_TLD_ALIASES: Record<string, string> = { uk: "GB" };
const SECOND_LEVEL_LABELS = new Set([
	"ac",
	"co",
	"com",
	"edu",
	"gov",
	"net",
	"or",
	"org",
]);

const PRICING_PATH_RE =
	/^(?:pricing|plans|plans-and-pricing|prices?|buy|purchase|upgrade|premium|pro)$/i;
const PRICING_TEXT_RE = /^(?:pricing|plans|prices|plans (?:&|and) pricing)$/i;
const DEALS_PATH_RE =
	/^(?:deals?|offers?|sale|promo(?:tions?)?|black-friday|cyber-monday|bfcm|holiday(?:-sale)?|discounts?|12-12|1212)$/i;
const DEALS_TEXT_RE =
	/\b(?:deals?|offers?|sale|promo|black\s+friday|cyber\s+monday|discounts?)\b/i;
const BLOG_PATH_RE =
	/^(?:blog|news|updates|announcements|newsroom|journal|articles)$/i;
const BLOG_TEXT_RE = /^(?:blog|news|updates|announcements|newsroom)$/i;
const BLOG_POST_RE =
	/\b(?:black[-\s]friday|cyber[-\s]monday|bfcm|12[.-]12|double[-\s]twelve|holiday|year[-\s]end|sale|deals?|discounts?|\d{1,2}\s?%\s?off|\d{1,2}-percent-off)\b/i;

export interface DealCampaign {
	endsAt: Date;
	name: string;
	slug: string;
	startsAt: Date;
}

export interface PageLink {
	text: string;
	url: string;
}

export interface DealLinks {
	blog?: string;
	deals?: string;
	pricing?: string;
}

export type DealPageStatus = "deal" | "ended" | "none" | "other-campaign";

export interface DealDetection {
	code?: string;
	/** Single local currency of the prices, as its country. */
	currencyCountry?: string;
	discountPercent?: number;
	endsAt?: Date;
	/** The sentences the rules matched, for the AI step and the log. */
	evidence: string[];
	families: CampaignFamily[];
	status: DealPageStatus;
	/** Countries a "valid in" text names, or ["WW"]. */
	validIn: string[];
}

/** The site a host belongs to: example.com for www.example.com. */
export function registrableDomain(hostname: string): string {
	const labels = hostname
		.toLowerCase()
		.replace(TRAILING_DOT_RE, "")
		.split(".")
		.filter(Boolean);
	const last = labels.at(-1) ?? "";
	const second = labels.at(-2) ?? "";
	const take =
		labels.length > 2 &&
		last.length === COUNTRY_TLD_LENGTH &&
		SECOND_LEVEL_LABELS.has(second)
			? 3
			: 2;
	return labels.slice(-take).join(".");
}

/** Whether `url` is an https page on the same site as `siteHost`. */
export function isOnSite(url: string, siteHost: string): boolean {
	try {
		const parsed = new URL(url);
		return (
			parsed.protocol === "https:" &&
			registrableDomain(parsed.hostname) === registrableDomain(siteHost)
		);
	} catch {
		return false;
	}
}

function anchorText(raw: string): string {
	return decodeEntities(raw.replace(TAG_RE, " ").replace(SPACE_RE, " "))
		.trim()
		.slice(0, 80);
}

/** Same-site https links of a page with their text, without query or hash. */
export function siteLinks(html: string, pageUrl: string): PageLink[] {
	const base = new URL(pageUrl);
	const links = new Map<string, PageLink>();
	for (const match of html.matchAll(ANCHOR_RE)) {
		const href = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
		let url: URL;
		try {
			url = new URL(href, base);
		} catch {
			continue;
		}
		if (!isOnSite(url.href, base.hostname)) {
			continue;
		}
		url.search = "";
		url.hash = "";
		if (!links.has(url.href)) {
			links.set(url.href, { text: anchorText(match[4] ?? ""), url: url.href });
		}
	}
	return [...links.values()];
}

function pathSegments(url: string): string[] {
	return new URL(url).pathname
		.replace(TRAILING_SLASHES_RE, "")
		.split("/")
		.filter(Boolean);
}

/**
 * The last path segment when the path is one to `depth` segments deep. The
 * home page itself (a "/#pricing" link) has none.
 */
function shallowSegment(url: string, depth: number): string | undefined {
	const segments = pathSegments(url);
	return segments.length > 0 && segments.length <= depth
		? segments.at(-1)
		: undefined;
}

function isPricingLink(link: PageLink): boolean {
	const segment = shallowSegment(link.url, 2);
	return (
		segment !== undefined &&
		(PRICING_PATH_RE.test(segment) || PRICING_TEXT_RE.test(link.text))
	);
}

function isDealsLink(link: PageLink): boolean {
	const segment = shallowSegment(link.url, 2);
	return (
		segment !== undefined &&
		(DEALS_PATH_RE.test(segment) || DEALS_TEXT_RE.test(link.text))
	);
}

function isBlogLink(link: PageLink): boolean {
	const segment = shallowSegment(link.url, 1);
	return (
		(segment !== undefined && BLOG_PATH_RE.test(segment)) ||
		(pathSegments(link.url).length === 1 && BLOG_TEXT_RE.test(link.text))
	);
}

/**
 * The pricing, deals and blog pages a home page links to: paths such as
 * /pricing, /plans, /deals, /blog, or nav links with those words.
 */
export function discoverDealLinks(html: string, pageUrl: string): DealLinks {
	const links = siteLinks(html, pageUrl);
	return {
		pricing: links.find(isPricingLink)?.url,
		deals: links.find(isDealsLink)?.url,
		blog: links.find(isBlogLink)?.url,
	};
}

/** Posts on a blog index whose link names a sale, at most two. */
export function blogDealPosts(html: string, pageUrl: string): string[] {
	const index = new URL(pageUrl);
	index.search = "";
	index.hash = "";
	return siteLinks(html, pageUrl)
		.filter(
			(link) =>
				link.url !== index.href &&
				pathSegments(link.url).length >= 2 &&
				(BLOG_POST_RE.test(link.text) ||
					BLOG_POST_RE.test(new URL(link.url).pathname.replaceAll("-", " ")))
		)
		.slice(0, MAX_BLOG_POSTS)
		.map((link) => link.url);
}

/** The campaign families a campaign takes deals from. */
export function campaignFamilies(campaign: DealCampaign): Set<CampaignFamily> {
	const label = `${campaign.slug} ${campaign.name}`;
	const families = new Set<CampaignFamily>();
	for (const { family, re } of CAMPAIGN_NAME_FAMILIES) {
		if (re.test(label)) {
			families.add(family);
		}
	}
	const month = campaign.startsAt.getUTCMonth();
	if (month === NOVEMBER || month === DECEMBER) {
		families.add("year-end");
	}
	return families.size > 0 ? families : new Set(ALL_FAMILIES);
}

function familiesIn(sentence: string): CampaignFamily[] {
	return FAMILY_PATTERNS.filter(({ re }) => re.test(sentence)).map(
		({ family }) => family
	);
}

function percentsIn(sentence: string): number[] {
	const found: number[] = [];
	for (const re of PERCENT_RES) {
		for (const match of sentence.matchAll(re)) {
			const value = Number(match[1]);
			if (value > 0 && value <= MAX_DISCOUNT) {
				found.push(value);
			}
		}
	}
	return found;
}

function isCodeToken(token: string): boolean {
	return (
		token.length >= MIN_CODE_LENGTH &&
		token.length <= MAX_CODE_LENGTH &&
		token === token.toUpperCase() &&
		UPPER_LETTER_RE.test(token) &&
		!CODE_STOP_WORDS.has(token)
	);
}

/** Coupon codes in a sentence: upper case tokens after "code" words. */
export function codesIn(sentence: string): string[] {
	const found: string[] = [];
	for (const re of CODE_RES) {
		for (const match of sentence.matchAll(re)) {
			const token = match[1] ?? "";
			if (isCodeToken(token) && !found.includes(token)) {
				found.push(token);
			}
		}
	}
	return found;
}

function monthIndex(name: string): number | undefined {
	const lower = name.toLowerCase();
	const index = MONTH_NAMES.findIndex(
		(month) =>
			month.startsWith(lower) || (lower === "sept" && month === "september")
	);
	return index === -1 ? undefined : index;
}

function endOfDay(year: number, month: number, day: number): Date | undefined {
	if (day < 1 || day > MAX_DAY) {
		return;
	}
	const date = new Date(
		Date.UTC(year, month, day, LAST_HOUR, LAST_SECOND, LAST_SECOND)
	);
	return date.getUTCMonth() === month ? date : undefined;
}

/** A date without a year: the one within half a year of `reference`. */
function nearestYear(month: number, day: number, reference: Date): number {
	const year = reference.getUTCFullYear();
	const candidate = Date.UTC(year, month, day);
	if (candidate < reference.getTime() - HALF_YEAR_MS) {
		return year + 1;
	}
	if (candidate > reference.getTime() + HALF_YEAR_MS) {
		return year - 1;
	}
	return year;
}

function dateFromMatch(
	match: RegExpMatchArray,
	reference: Date
): Date | undefined {
	if (match[1]) {
		return endOfDay(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
	}
	const monthName = match[4] ?? match[8] ?? "";
	const dayText = match[5] ?? match[7] ?? "";
	const yearText = match[6] ?? match[9];
	const month = monthIndex(monthName);
	if (month === undefined) {
		return;
	}
	const day = Number(dayText);
	const year = yearText ? Number(yearText) : nearestYear(month, day, reference);
	return endOfDay(year, month, day);
}

/**
 * The first end date a text gives ("ends December 12", "valid until 31
 * Dec 2026", "through 2026-12-15"), at the end of that day (UTC). A date
 * without a year is read as the one nearest to `reference`.
 */
export function findEndDate(text: string, reference: Date): Date | undefined {
	for (const match of text.matchAll(END_DATE_RE)) {
		const date = dateFromMatch(match, reference);
		if (date) {
			return date;
		}
	}
	return;
}

/** The single local currency of the prices on a page, as its country. */
export function currencyCountry(text: string): string | undefined {
	const countries = CURRENCY_PATTERNS.filter(({ re }) => re.test(text)).map(
		({ country }) => country
	);
	return countries.length === 1 ? countries[0] : undefined;
}

/** Countries a "valid in ..." text names, ["WW"] for "valid worldwide". */
export function validInCountries(text: string): string[] {
	if (WORLDWIDE_RE.test(text)) {
		return [WORLDWIDE_COUNTRY];
	}
	const codes = new Set<string>();
	for (const match of text.matchAll(VALID_IN_RE)) {
		const segment = match[1] ?? "";
		for (const { codes: names, re } of COUNTRY_NAME_PATTERNS) {
			if (re.test(segment)) {
				for (const code of names) {
					codes.add(code);
				}
			}
		}
	}
	return [...codes];
}

/** The country of a country-code domain (.sg, .com.my, .co.uk), if any. */
export function countryFromHost(hostname: string): string | undefined {
	const tld = hostname
		.toLowerCase()
		.replace(TRAILING_DOT_RE, "")
		.split(".")
		.at(-1);
	if (!tld || tld.length !== COUNTRY_TLD_LENGTH) {
		return;
	}
	if (VANITY_COUNTRY_TLDS.has(tld)) {
		return;
	}
	return COUNTRY_TLD_ALIASES[tld] ?? tld.toUpperCase();
}

/**
 * Countries of a scraped deal. There is no owner input for scraped deals,
 * so: the "valid in" text, else the country domain, else the single local
 * currency of the prices, else worldwide.
 */
export function tagDealCountries(input: {
	currencyCountry?: string;
	hostname: string;
	validIn: readonly string[];
}): string[] {
	if (input.validIn.length > 0) {
		return [...input.validIn];
	}
	const fromHost = countryFromHost(input.hostname);
	if (fromHost) {
		return [fromHost];
	}
	return input.currencyCountry ? [input.currencyCountry] : [WORLDWIDE_COUNTRY];
}

export function splitSentences(text: string): string[] {
	return text
		.split(SENTENCE_SPLIT_RE)
		.map((sentence) => sentence.replace(SPACE_RE, " ").trim())
		.filter(Boolean);
}

interface SentenceSignals {
	codes: string[];
	/** Telling sentences, the sentence after each, and sale sentences. */
	context: string[];
	evidence: string[];
	families: Set<CampaignFamily>;
	percents: number[];
}

/** Reads one sentence into `signals`; true when it names a deal. */
function readSentence(
	sentence: string,
	signals: SentenceSignals,
	afterTelling: boolean
): boolean {
	const families = familiesIn(sentence);
	for (const family of families) {
		signals.families.add(family);
	}
	const standing = families.length === 0 && STANDING_DISCOUNT_RE.test(sentence);
	const percents = standing ? [] : percentsIn(sentence);
	const codes = codesIn(sentence);
	signals.percents.push(...percents);
	for (const code of codes) {
		if (!signals.codes.includes(code)) {
			signals.codes.push(code);
		}
	}
	const telling =
		families.length > 0 || percents.length > 0 || codes.length > 0;
	if (telling && signals.evidence.length < MAX_EVIDENCE) {
		signals.evidence.push(sentence.slice(0, MAX_EVIDENCE_CHARS));
	}
	if (telling || afterTelling || SALE_RE.test(sentence)) {
		signals.context.push(sentence);
	}
	return telling;
}

function pageStatus(
	signals: SentenceSignals,
	targets: Set<CampaignFamily>,
	endsAt: Date | undefined,
	campaign: DealCampaign,
	saleWords: boolean
): DealPageStatus {
	const hasOffer = signals.percents.length > 0 || signals.codes.length > 0;
	if (!hasOffer) {
		return "none";
	}
	if (endsAt && endsAt.getTime() < campaign.startsAt.getTime()) {
		return "ended";
	}
	const found = [...signals.families];
	if (found.some((family) => targets.has(family))) {
		return "deal";
	}
	const otherCampaign = found.length > 0;
	if (endsAt && (saleWords || otherCampaign)) {
		return "deal";
	}
	return otherCampaign ? "other-campaign" : "none";
}

/**
 * Whether the visible text of a page shows an active deal for a campaign.
 * "deal": a discount or code with the campaign's own words, or with sale
 * words and an end date inside or after the campaign. "ended": the deal
 * ends before the campaign starts. "other-campaign": another campaign's
 * deal with no date that reaches this one. "none": no discount found.
 */
export function detectDeal(
	text: string,
	campaign: DealCampaign
): DealDetection {
	const signals: SentenceSignals = {
		codes: [],
		context: [],
		evidence: [],
		families: new Set(),
		percents: [],
	};
	let afterTelling = false;
	for (const sentence of splitSentences(text)) {
		afterTelling = readSentence(sentence, signals, afterTelling);
	}
	const context = signals.context.join("\n");
	const endsAt = findEndDate(context, campaign.startsAt);
	const status = pageStatus(
		signals,
		campaignFamilies(campaign),
		endsAt,
		campaign,
		SALE_RE.test(context)
	);
	return {
		code: signals.codes[0],
		currencyCountry: currencyCountry(text),
		discountPercent:
			signals.percents.length > 0 ? Math.max(...signals.percents) : undefined,
		endsAt,
		evidence: signals.evidence,
		families: [...signals.families],
		status,
		validIn: validInCountries(text),
	};
}

/** A plain headline from the rules, when the AI step gives none. */
export function ruleHeadline(
	merchantName: string,
	detection: Pick<DealDetection, "code" | "discountPercent">
): string {
	const offer =
		detection.discountPercent === undefined
			? `${merchantName} deal`
			: `${detection.discountPercent}% off ${merchantName}`;
	const withCode = detection.code ? ` with code ${detection.code}` : "";
	return `${offer}${withCode}`.slice(0, MAX_HEADLINE_CHARS);
}
