/**
 * Rules of the deals stage, without network or database: which links of a
 * merchant's home page lead to pricing, deal and blog pages, whether a page
 * shows an active deal for a campaign, and which countries a deal is for.
 * The AI step only sees pages these rules call a deal.
 */
import { currencyCountry, validInCountries } from "./deals-countries.ts";
import { SPACE_RE } from "./deals-links.ts";

export {
	countryFromHost,
	currencyCountry,
	SEA_COUNTRY_CODES,
	tagDealCountries,
	validInCountries,
	WORLDWIDE_COUNTRY,
} from "./deals-countries.ts";
export {
	blogDealPosts,
	type DealLinks,
	discoverDealLinks,
	isOnSite,
	type PageLink,
	registrableDomain,
	siteLinks,
} from "./deals-links.ts";

const MAX_EVIDENCE = 8;
const MAX_EVIDENCE_CHARS = 240;
const MAX_DISCOUNT = 99;
const MIN_CODE_LENGTH = 3;
const MAX_CODE_LENGTH = 24;
const MAX_HEADLINE_CHARS = 160;
const HALF_YEAR_MS = 183 * 86_400_000;
const NOVEMBER = 10;
const DECEMBER = 11;
const LAST_SECOND = 59;
const LAST_HOUR = 23;
const MAX_DAY = 31;

const SENTENCE_SPLIT_RE = /\n+|(?<=[.!?])\s+/;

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

export interface DealCampaign {
	endsAt: Date;
	name: string;
	slug: string;
	startsAt: Date;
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
