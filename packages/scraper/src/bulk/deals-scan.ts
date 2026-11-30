import type { CreateDealInput } from "@updatenight/db";
import { errorText } from "../error-text.ts";
import type { DealAnswer } from "./deals-ai.ts";
import type { PoliteFetcher } from "./deals-fetch.ts";
import {
	type DealMerchant,
	MAX_DEAL_ERROR_CHARS,
	type StoredCampaign,
} from "./deals-merchants.ts";
import {
	blogDealPosts,
	type DealCampaign,
	type DealDetection,
	detectDeal,
	discoverDealLinks,
	ruleHeadline,
	tagDealCountries,
} from "./deals-rules.ts";
import { htmlToText } from "./page-text.ts";

const PAGE_TEXT_CHARS = 20_000;
const MAX_HEADLINE_CHARS = 160;
const MAX_DISCOUNT = 99;
const MIN_CODE_LENGTH = 3;
const MAX_CODE_LENGTH = 24;
const ISO_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CODE_RE = /^[A-Za-z0-9_-]+$/;
const COUNTRY_RE = /^[A-Z]{2}$/;
// En and em dash, by code so the source holds no dash character.
const DASHES = [String.fromCharCode(0x20_13), String.fromCharCode(0x20_14)];
const LAST_SECOND = 59;
const LAST_HOUR = 23;

export interface ScannedPage {
	detection: DealDetection;
	kind: "blog" | "deals" | "home" | "pricing";
	text: string;
	url: string;
}

export interface MerchantScan {
	/** The page customers claim the deal on: deals page, else pricing. */
	claimUrl?: string;
	errors: string[];
	pages: ScannedPage[];
}

const PAGE_PRIORITY: Record<ScannedPage["kind"], number> = {
	deals: 0,
	pricing: 1,
	blog: 2,
	home: 3,
};

async function readPage(
	fetcher: PoliteFetcher,
	url: string,
	kind: ScannedPage["kind"],
	campaign: DealCampaign,
	scan: MerchantScan
): Promise<{ html: string; page: ScannedPage } | undefined> {
	try {
		const fetched = await fetcher.fetchPage(url);
		const text = htmlToText(fetched.html, PAGE_TEXT_CHARS);
		const page: ScannedPage = {
			detection: detectDeal(text, campaign),
			kind,
			text,
			url: fetched.url,
		};
		scan.pages.push(page);
		return { html: fetched.html, page };
	} catch (error) {
		scan.errors.push(`${url}: ${errorText(error, MAX_DEAL_ERROR_CHARS)}`);
		return;
	}
}

/** Reads the home, deals, pricing and blog pages of one merchant. */
export async function scanMerchant(
	fetcher: PoliteFetcher,
	merchant: DealMerchant,
	campaign: DealCampaign
): Promise<MerchantScan> {
	const scan: MerchantScan = { errors: [], pages: [] };
	const home = await readPage(
		fetcher,
		merchant.homeUrl,
		"home",
		campaign,
		scan
	);
	if (!home) {
		return scan;
	}
	const links = discoverDealLinks(home.html, home.page.url);
	if (links.deals) {
		const deals = await readPage(fetcher, links.deals, "deals", campaign, scan);
		scan.claimUrl = deals?.page.url;
	}
	const pricingUrl = links.pricing ?? new URL("/pricing", home.page.url).href;
	const pricing = await readPage(
		fetcher,
		pricingUrl,
		"pricing",
		campaign,
		scan
	);
	scan.claimUrl ??= pricing?.page.url;
	if (links.blog) {
		const blog = await readPage(fetcher, links.blog, "blog", campaign, scan);
		for (const post of blog ? blogDealPosts(blog.html, blog.page.url) : []) {
			await readPage(fetcher, post, "blog", campaign, scan);
		}
	}
	return scan;
}

function pageScore(page: ScannedPage): number {
	const { detection } = page;
	return (
		(detection.code ? 2 : 0) +
		(detection.discountPercent === undefined ? 0 : 1) +
		(detection.endsAt ? 1 : 0)
	);
}

/** The page with the strongest deal signals; deals and pricing pages first. */
export function bestDealPage(
	pages: readonly ScannedPage[]
): ScannedPage | undefined {
	return pages
		.filter((page) => page.detection.status === "deal")
		.sort(
			(a, b) =>
				pageScore(b) - pageScore(a) ||
				PAGE_PRIORITY[a.kind] - PAGE_PRIORITY[b.kind]
		)[0];
}

function endOfIsoDay(value: string | null): Date | undefined {
	const match = ISO_DAY_RE.exec(value ?? "");
	if (!match) {
		return;
	}
	const month = Number(match[2]) - 1;
	const date = new Date(
		Date.UTC(
			Number(match[1]),
			month,
			Number(match[3]),
			LAST_HOUR,
			LAST_SECOND,
			LAST_SECOND
		)
	);
	return date.getUTCMonth() === month ? date : undefined;
}

function percentOnPage(value: number | null, text: string): number | undefined {
	if (value === null || !Number.isInteger(value)) {
		return;
	}
	if (value <= 0 || value > MAX_DISCOUNT) {
		return;
	}
	const pattern = new RegExp(`\\b${value}\\s?(?:%|percent)`, "i");
	return pattern.test(text) ? value : undefined;
}

function codeOnPage(value: string | null, text: string): string | undefined {
	const code = value?.trim() ?? "";
	const valid =
		code.length >= MIN_CODE_LENGTH &&
		code.length <= MAX_CODE_LENGTH &&
		CODE_RE.test(code);
	return valid && text.includes(code) ? code : undefined;
}

/** Long dashes in a headline become commas (house style: no em dashes). */
export function withoutDashes(text: string): string {
	let result = text;
	for (const dash of DASHES) {
		result = result
			.split(dash)
			.map((part) => part.trim())
			.join(", ");
	}
	return result;
}

export interface DealFields {
	code?: string;
	currencyCountry?: string;
	discountPercent?: number;
	endsAt?: Date;
	headline: string;
	validIn: string[];
}

/**
 * The deal fields from the rules, refined by the AI answer. The answer is
 * trusted only where the page backs it: the code must be on the page as
 * written, the percent must be on the page. A "no deal" answer drops it.
 */
export function mergeAiAnswer(
	merchantName: string,
	page: { detection: DealDetection; text: string },
	answer: DealAnswer | undefined
): DealFields | undefined {
	const { detection, text } = page;
	const rules: DealFields = {
		code: detection.code,
		currencyCountry: detection.currencyCountry,
		discountPercent: detection.discountPercent,
		endsAt: detection.endsAt,
		headline: ruleHeadline(merchantName, detection),
		validIn: detection.validIn,
	};
	if (!answer) {
		return rules;
	}
	if (!answer.isDeal) {
		return;
	}
	const countries = answer.countries
		.map((code) => code.trim().toUpperCase())
		.filter((code) => COUNTRY_RE.test(code));
	const headline = withoutDashes(answer.headline)
		.trim()
		.slice(0, MAX_HEADLINE_CHARS);
	return {
		code: codeOnPage(answer.code, text) ?? rules.code,
		currencyCountry: rules.currencyCountry,
		discountPercent:
			percentOnPage(answer.discountPercent, text) ?? rules.discountPercent,
		endsAt: endOfIsoDay(answer.endsAt) ?? rules.endsAt,
		headline: headline || rules.headline,
		validIn: countries.length > 0 ? countries : rules.validIn,
	};
}

/**
 * The createDeal input of a scraped deal. No status and no paid position:
 * createDeal keeps every scraped deal a draft.
 */
export function scrapedDealInput(
	merchant: DealMerchant,
	campaign: StoredCampaign,
	fields: DealFields,
	where: { claimUrl?: string; sourcePageUrl: string }
): CreateDealInput {
	const endsAt =
		fields.endsAt && fields.endsAt.getTime() > campaign.startsAt.getTime()
			? fields.endsAt
			: campaign.endsAt;
	return {
		campaignId: String(campaign._id),
		entryId: merchant.entryId,
		merchantName: merchant.name,
		merchantUrl: merchant.homeUrl,
		kind: "software",
		category: merchant.category,
		countries: tagDealCountries({
			currencyCountry: fields.currencyCountry,
			hostname: merchant.host,
			validIn: fields.validIn,
		}),
		headline: fields.headline,
		discountPercent: fields.discountPercent,
		code: fields.code,
		dealUrl: where.claimUrl ?? where.sourcePageUrl,
		sourcePageUrl: where.sourcePageUrl,
		startsAt: campaign.startsAt,
		endsAt,
	};
}
