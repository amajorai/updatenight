import {
	type CampaignStatus,
	DEAL_KINDS,
	type DealFeaturedTier,
	type DealKind,
	SEA_COUNTRIES,
	WORLDWIDE,
} from "@updatenight/types/deals";

/**
 * Pure helpers of the public /deals page: URL filters, the country picker
 * order, the country rule, deal order, the campaign shown by default and
 * the share links. No Next.js imports, so the unit tests run them directly.
 */

/** A campaign as GET /api/campaigns sends it (dates are ISO strings). */
export interface CampaignView {
	_id: string;
	countries: string[];
	description?: string;
	endsAt: string;
	kinds: DealKind[];
	name: string;
	slug: string;
	startsAt: string;
	status: CampaignStatus;
}

/** The catalog entry of a merchant, when the API joins it to the deal. */
export interface DealEntryView {
	logo?: string;
	name: string;
}

/** A deal as GET /api/deals sends it (dates are ISO strings). */
export interface DealView {
	_id: string;
	affiliateUrl?: string;
	campaignId: string;
	category?: string;
	code?: string;
	countries: string[];
	createdAt?: string;
	dealUrl: string;
	discountPercent?: number;
	endsAt: string;
	entry?: DealEntryView;
	entryId?: string;
	featured: DealFeaturedTier;
	headline: string;
	kind: DealKind;
	merchantName: string;
	merchantUrl: string;
	startsAt: string;
}

export interface DealsPage {
	deals: DealView[];
	nextCursor?: string;
}

export interface DealFilters {
	campaign?: string;
	category?: string;
	/** An ISO 3166 alpha-2 code or "WW". Absent means every country. */
	country?: string;
	cursor?: string;
	kind?: DealKind;
}

export const DEALS_PATH = "/deals";
export const DEALS_PAGE_SIZE = 24;
/** The country the page shows when the URL names none. */
export const DEFAULT_COUNTRY = "SG";
/** Paid Campaign hero banners per country and campaign. */
export const HERO_SLOTS_PER_COUNTRY = 3;

const COUNTRY_CODE = /^[A-Za-z]{2}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const CURSOR = /^[A-Za-z0-9_\-.:=]{1,200}$/;

type RawParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined): string | undefined {
	const raw = Array.isArray(value) ? value[0] : value;
	const trimmed = raw?.trim();
	return trimmed ? trimmed : undefined;
}

/** Upper-case country code, or undefined when the value is not one. */
export function normalizeCountry(
	value: string | undefined
): string | undefined {
	if (!(value && COUNTRY_CODE.test(value))) {
		return;
	}
	return value.toUpperCase();
}

function isDealKind(value: string | undefined): value is DealKind {
	return (DEAL_KINDS as readonly string[]).includes(value ?? "");
}

/** The kind for a select value, undefined for "all" or anything unknown. */
export function toDealKind(value: string | undefined): DealKind | undefined {
	const kind = value?.trim().toLowerCase();
	return isDealKind(kind) ? kind : undefined;
}

/**
 * Read the filters from the page URL. Unknown or malformed values are
 * dropped, so a hand-edited URL still renders a page.
 */
export function parseDealFilters(params: RawParams): DealFilters {
	const filters: DealFilters = {};
	const campaign = firstValue(params.campaign)?.toLowerCase();
	if (campaign && SLUG.test(campaign)) {
		filters.campaign = campaign;
	}
	const country = normalizeCountry(firstValue(params.country));
	if (country) {
		filters.country = country;
	}
	const kind = firstValue(params.kind)?.toLowerCase();
	if (isDealKind(kind)) {
		filters.kind = kind;
	}
	const category = firstValue(params.category)?.toLowerCase();
	if (category && SLUG.test(category)) {
		filters.category = category;
	}
	const cursor = firstValue(params.cursor);
	if (cursor && CURSOR.test(cursor)) {
		filters.cursor = cursor;
	}
	return filters;
}

const FILTER_KEYS = ["campaign", "country", "kind", "category"] as const;

/** Query string for the filters, keys in a fixed order (no leading "?"). */
export function dealFiltersQuery(
	filters: DealFilters,
	{ withCursor = false }: { withCursor?: boolean } = {}
): string {
	const search = new URLSearchParams();
	for (const key of FILTER_KEYS) {
		const value = filters[key];
		if (value) {
			search.set(key, value);
		}
	}
	if (withCursor && filters.cursor) {
		search.set("cursor", filters.cursor);
	}
	return search.toString();
}

/** Path of a campaign page, for example "/deals/12-12-2026". */
export function campaignPath(slug: string): string {
	return `${DEALS_PATH}/${encodeURIComponent(slug)}`;
}

/** Path of one deal's own page. */
export function dealPath(campaignSlug: string, dealId: string): string {
	return `${campaignPath(campaignSlug)}/${encodeURIComponent(dealId)}`;
}

/**
 * Page URL for the filters. A campaign goes into the path, the default
 * country is left out, and the cursor never goes into a shared URL.
 */
export function dealsHref(filters: DealFilters): string {
	const { campaign, ...rest } = filters;
	const query = dealFiltersQuery({
		...rest,
		country: rest.country === DEFAULT_COUNTRY ? undefined : rest.country,
	});
	const base = campaign ? campaignPath(campaign) : DEALS_PATH;
	return query ? `${base}?${query}` : base;
}

/** The country the page shows: the URL's, else Singapore. */
export function effectiveCountry(
	filters: Pick<DealFilters, "country">
): string {
	return filters.country ?? DEFAULT_COUNTRY;
}

const DEAL_ID = /^[a-f0-9]{24}$/;

/** A deal id from a route segment (a Mongo ObjectId), else undefined. */
export function parseDealId(value: string | undefined): string | undefined {
	const id = value?.trim().toLowerCase();
	return id && DEAL_ID.test(id) ? id : undefined;
}

/** A campaign slug from a route segment, else undefined. */
export function parseCampaignSlug(
	value: string | undefined
): string | undefined {
	const slug = value?.trim().toLowerCase();
	return slug && SLUG.test(slug) ? slug : undefined;
}

/** API path of GET /api/deals for the filters. */
export function dealsApiPath(
	filters: DealFilters,
	limit = DEALS_PAGE_SIZE
): string {
	const search = new URLSearchParams(
		dealFiltersQuery(filters, { withCursor: true })
	);
	search.set("limit", String(limit));
	return `/api/deals?${search.toString()}`;
}

// Picker order: Singapore, Malaysia, the rest of Southeast Asia, then the
// United States and the United Kingdom, then every other country by name.
const PRIORITY_COUNTRIES: readonly string[] = [...SEA_COUNTRIES, "US", "GB"];

/** The quick picks next to Singapore, in the Designer's order. */
export const QUICK_COUNTRIES: readonly string[] = [
	"MY",
	"ID",
	"PH",
	"TH",
	"VN",
];

/** Shown under "More" even before any deal names them. */
const DEFAULT_MORE_COUNTRIES: readonly string[] = [
	"US",
	"GB",
	"AU",
	"IN",
	"JP",
];

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string): string {
	if (code === WORLDWIDE) {
		return "Worldwide";
	}
	try {
		return regionNames.of(code) ?? code;
	} catch {
		return code;
	}
}

/**
 * Country codes for the picker: the fixed priority list first, then the
 * other given codes sorted by English name. "WW" and duplicates are left
 * out (the picker shows Worldwide as its own option).
 */
export function orderCountries(extra: Iterable<string> = []): string[] {
	const others = new Set<string>();
	for (const raw of extra) {
		const code = normalizeCountry(raw);
		if (code && code !== WORLDWIDE && !PRIORITY_COUNTRIES.includes(code)) {
			others.add(code);
		}
	}
	const sortedOthers = [...others].sort((a, b) =>
		countryName(a).localeCompare(countryName(b), "en")
	);
	return [...PRIORITY_COUNTRIES, ...sortedOthers];
}

/**
 * The "More" menu of the picker: the smaller Southeast Asian markets when a
 * campaign or deal names them, then the United States and the United
 * Kingdom, then the other countries by name. Singapore and the quick picks
 * are not repeated, and the chosen country is always in the list.
 */
export function moreCountries(
	extra: Iterable<string> = [],
	chosen?: string
): string[] {
	const named = new Set<string>();
	for (const raw of [...extra, ...(chosen ? [chosen] : [])]) {
		const code = normalizeCountry(raw);
		if (code) {
			named.add(code);
		}
	}
	const shown = new Set([DEFAULT_COUNTRY, ...QUICK_COUNTRIES, WORLDWIDE]);
	const sea: readonly string[] = SEA_COUNTRIES;
	return orderCountries([...named, ...DEFAULT_MORE_COUNTRIES]).filter(
		(code) =>
			!shown.has(code) &&
			(named.has(code) ||
				DEFAULT_MORE_COUNTRIES.includes(code) ||
				!sea.includes(code))
	);
}

/**
 * The country rule: a deal shows for a country when it is tagged with that
 * country or with Worldwide. Without a country every deal shows; with
 * "WW" only worldwide deals show.
 */
export function dealMatchesCountry(
	deal: Pick<DealView, "countries">,
	country: string | undefined
): boolean {
	if (!country) {
		return true;
	}
	const codes = deal.countries.map((code) => code.toUpperCase());
	return codes.includes(country) || codes.includes(WORLDWIDE);
}

const TIER_RANK: Record<DealFeaturedTier, number> = {
	hero: 0,
	pass: 1,
	featured: 2,
	none: 3,
};

function newestTime(deal: Pick<DealView, "createdAt" | "startsAt">): number {
	const time = Date.parse(deal.createdAt ?? deal.startsAt);
	return Number.isNaN(time) ? 0 : time;
}

/**
 * Public order, the same as the API: hero, pass, featured, then the rest,
 * newest first inside each tier, id as the last tie breaker so the order
 * never depends on the input order.
 */
export function compareDeals(
	a: Pick<DealView, "_id" | "createdAt" | "featured" | "startsAt">,
	b: Pick<DealView, "_id" | "createdAt" | "featured" | "startsAt">
): number {
	const tier = TIER_RANK[a.featured] - TIER_RANK[b.featured];
	if (tier !== 0) {
		return tier;
	}
	const time = newestTime(b) - newestTime(a);
	if (time !== 0) {
		return time;
	}
	if (a._id === b._id) {
		return 0;
	}
	return a._id < b._id ? 1 : -1;
}

export function sortDeals<T extends DealView>(deals: readonly T[]): T[] {
	return [...deals].sort(compareDeals);
}

/** Paid hero deals go to the CampaignHero slot, the rest to the grid. */
export function splitHeroDeals(deals: readonly DealView[]): {
	grid: DealView[];
	hero: DealView[];
} {
	const sorted = sortDeals(deals);
	return {
		hero: sorted.filter((deal) => deal.featured === "hero"),
		grid: sorted.filter((deal) => deal.featured !== "hero"),
	};
}

function campaignTime(value: string): number {
	const time = Date.parse(value);
	return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

/**
 * The campaign the page shows: the one in the URL when it exists, else the
 * open campaign that started first, else the next upcoming one. Closed or
 * ended campaigns are only shown when the URL asks for them.
 */
export function pickCampaign(
	campaigns: readonly CampaignView[],
	slug: string | undefined,
	now: Date
): CampaignView | undefined {
	if (slug) {
		const asked = campaigns.find((campaign) => campaign.slug === slug);
		if (asked) {
			return asked;
		}
	}
	const nowTime = now.getTime();
	const byStart = [...campaigns].sort(
		(a, b) => campaignTime(a.startsAt) - campaignTime(b.startsAt)
	);
	const open = byStart.find(
		(campaign) =>
			campaign.status === "open" && campaignTime(campaign.endsAt) > nowTime
	);
	if (open) {
		return open;
	}
	return byStart.find(
		(campaign) =>
			campaign.status === "upcoming" &&
			campaignTime(campaign.startsAt) > nowTime
	);
}

export interface Countdown {
	days: number;
	hours: number;
	minutes: number;
}

/** Whole days, hours and minutes until `target`, never negative. */
export function countdownTo(target: string, now: Date): Countdown {
	const ms = Math.max(0, Date.parse(target) - now.getTime());
	const totalMinutes = Number.isNaN(ms) ? 0 : Math.floor(ms / 60_000);
	return {
		days: Math.floor(totalMinutes / 1440),
		hours: Math.floor((totalMinutes % 1440) / 60),
		minutes: totalMinutes % 60,
	};
}

export function formatCountdown({ days, hours, minutes }: Countdown): string {
	const parts: string[] = [];
	if (days > 0) {
		parts.push(`${days} ${days === 1 ? "day" : "days"}`);
	}
	if (hours > 0) {
		parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`);
	}
	if (days === 0) {
		parts.push(`${minutes} ${minutes === 1 ? "minute" : "minutes"}`);
	}
	return parts.join(" ");
}

/**
 * Where the deal link goes: the affiliate link when there is one, else the
 * deal page. Paid or affiliate links are marked sponsored for search engines.
 * The referrer is kept, so merchants see the visit came from Update Night.
 */
export function dealOutbound(
	deal: Pick<DealView, "affiliateUrl" | "dealUrl" | "featured">
): { href: string; rel: string } {
	const affiliate = httpUrl(deal.affiliateUrl);
	const href = affiliate ?? httpUrl(deal.dealUrl) ?? "#";
	const paid = deal.featured !== "none" || Boolean(affiliate);
	return { href, rel: paid ? "sponsored noopener" : "noopener" };
}

const HTTP_URL = /^https?:\/\//i;

/** The URL when it is http or https, so a stored link can never run script. */
function httpUrl(value: string | undefined): string | undefined {
	return value && HTTP_URL.test(value.trim()) ? value.trim() : undefined;
}

/** Name and logo of the merchant: the catalog entry's when there is one. */
export function dealMerchant(deal: Pick<DealView, "entry" | "merchantName">): {
	logo?: string;
	name: string;
} {
	return {
		name: deal.entry?.name || deal.merchantName,
		logo: deal.entry?.logo,
	};
}

const dealDateFormat = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
	timeZone: "UTC",
});

/** "12 Dec 2026", or "" for a missing or broken date. */
export function formatDealDate(value: string | undefined): string {
	if (!value) {
		return "";
	}
	const time = Date.parse(value);
	return Number.isNaN(time) ? "" : dealDateFormat.format(time);
}

export const DEAL_KIND_LABELS: Record<DealKind, string> = {
	software: "Software",
	shop: "Shops",
};

export type ShareTarget = "x" | "linkedin" | "whatsapp" | "telegram";

/** Share URLs of the networks the share menu offers. */
export function shareLinks(
	url: string,
	text: string
): Record<ShareTarget, string> {
	const u = encodeURIComponent(url);
	const t = encodeURIComponent(text);
	return {
		x: `https://x.com/intent/post?text=${t}&url=${u}`,
		linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`,
		whatsapp: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`,
		telegram: `https://t.me/share/url?url=${u}&text=${t}`,
	};
}

/** The HTML id of a deal card, so a shared link can point at one deal. */
export function dealAnchorId(deal: Pick<DealView, "_id">): string {
	return `deal-${deal._id}`;
}

/**
 * The canonical path of a list: campaign and country only. Kind, category
 * and cursor views point search engines at the campaign and country page.
 */
export function canonicalDealsPath(filters: DealFilters): string {
	return dealsHref({ campaign: filters.campaign, country: filters.country });
}

/** A filtered or later page repeats its canonical page: noindex, follow. */
export function isRepeatView(filters: DealFilters): boolean {
	return Boolean(filters.cursor || filters.kind || filters.category);
}

/** Title and description of the page for a campaign and country. */
export function dealsPageText(
	campaign: Pick<CampaignView, "name" | "status"> | undefined,
	country: string | undefined
): { description: string; title: string } {
	const place =
		country === WORLDWIDE
			? ", worldwide"
			: ` in ${countryName(country ?? DEFAULT_COUNTRY)}`;
	if (!campaign) {
		return {
			title: `Deals${place}`,
			description: `Software and shop deals${place}, listed by the merchants and the Update Night team.`,
		};
	}
	if (campaign.status === "upcoming") {
		return {
			title: `${campaign.name} deals${place}`,
			description: `${campaign.name} deals${place} are coming soon. Merchants can list their deal now.`,
		};
	}
	return {
		title: `${campaign.name} deals${place}`,
		description: `${campaign.name} discounts and codes${place}: software and shop deals with their codes, countries and end dates.`,
	};
}

const TRAILING_STOP = /[.!?]+$/;

/** Title and description of one deal's own page. */
export function dealPageText(
	deal: Pick<
		DealView,
		"discountPercent" | "endsAt" | "entry" | "headline" | "merchantName"
	>,
	campaign: Pick<CampaignView, "name">
): { description: string; title: string } {
	const merchant = dealMerchant(deal);
	const discount =
		typeof deal.discountPercent === "number"
			? `${deal.discountPercent}% off`
			: undefined;
	const until = formatDealDate(deal.endsAt);
	const headline = deal.headline.trim().replace(TRAILING_STOP, "");
	return {
		title: discount
			? `${merchant.name} ${campaign.name} deal: ${discount}`
			: `${merchant.name} ${campaign.name} deal`,
		description: until
			? `${headline}. ${campaign.name} deal from ${merchant.name}, valid until ${until}.`
			: `${headline}. ${campaign.name} deal from ${merchant.name}.`,
	};
}

/** One deal as a schema.org Offer. `url` is its page; the deal link when absent. */
export function offerJsonLd(deal: DealView, url?: string) {
	const merchant = dealMerchant(deal);
	const discount =
		typeof deal.discountPercent === "number"
			? `${deal.discountPercent}% off`
			: undefined;
	const regions = deal.countries
		.map((code) => code.toUpperCase())
		.filter((code) => code !== WORLDWIDE);
	const worldwide = deal.countries.some(
		(code) => code.toUpperCase() === WORLDWIDE
	);
	return {
		"@type": "Offer",
		name: deal.headline,
		description: discount ? `${discount}: ${deal.headline}` : deal.headline,
		url: url ?? deal.dealUrl,
		validFrom: deal.startsAt,
		validThrough: deal.endsAt,
		category: deal.category,
		eligibleRegion:
			worldwide || regions.length === 0
				? undefined
				: regions.map((code) => ({ "@type": "Country", name: code })),
		priceSpecification: discount
			? {
					"@type": "PriceSpecification",
					description: discount,
				}
			: undefined,
		offeredBy: {
			"@type": "Organization",
			name: merchant.name,
			url: deal.merchantUrl,
		},
	};
}

/**
 * Structured data of the list: an ItemList of Offer items in page order.
 * schema.org has no discount percent on Offer, so the percent goes into the
 * description and a PriceSpecification description.
 */
export function dealsJsonLd({
	dealUrl,
	deals,
	name,
	url,
}: {
	/** Absolute URL of a deal's own page; the deal link when absent. */
	dealUrl?: (deal: DealView) => string;
	deals: readonly DealView[];
	name: string;
	url: string;
}) {
	return {
		"@context": "https://schema.org",
		"@type": "ItemList",
		name,
		url,
		numberOfItems: deals.length,
		itemListElement: deals.map((deal, index) => ({
			"@type": "ListItem",
			position: index + 1,
			item: offerJsonLd(deal, dealUrl?.(deal)),
		})),
	};
}
