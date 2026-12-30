/**
 * Types, constants, URL filters and paths of the public /deals page helpers.
 * Re-exported from deals.ts; import from there.
 */
import {
	type CampaignStatus,
	DEAL_KINDS,
	type DealFeaturedTier,
	type DealKind,
} from "@updatenight/types/deals";
import {
	catalogCategoryName,
	dealCategorySlug,
} from "@updatenight/types/taxonomy";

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
 * The category slug for a slug or for the name of a directory category.
 * Links with an old slug of this page ("dev-tools") still work.
 */
function toDealCategory(value: string | undefined): string | undefined {
	if (!value) {
		return;
	}
	const slug = dealCategorySlug(value);
	return SLUG.test(value.toLowerCase()) || catalogCategoryName(slug)
		? slug
		: undefined;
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
	const category = toDealCategory(firstValue(params.category));
	if (category) {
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
