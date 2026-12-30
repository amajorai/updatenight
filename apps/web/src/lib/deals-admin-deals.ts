/**
 * Deals list filters, deal actions and the deal edit form of the deals
 * admin helpers.
 */
import type { DealKind, DealSource, DealStatus } from "@updatenight/types";
import {
	changedKeys,
	pickFields,
} from "@updatenight/ui/lib/admin/changed-fields";
import {
	isoToZonedInput,
	zonedInputToIso,
} from "@updatenight/ui/lib/time-zone";
import {
	type AdminDealRow,
	COUNTRY_CODE,
	type FieldErrors,
	isDealKind,
	isDealSource,
	isDealStatus,
	isHttpUrl,
	normalizeCountries,
	type ValidationResult,
	WORLDWIDE_CODE,
} from "./deals-admin-shared";

// ---------------------------------------------------------------------------
// Deals list filters
// ---------------------------------------------------------------------------

export interface DealFilters {
	campaign?: string;
	country?: string;
	source?: DealSource;
	status?: DealStatus;
}

type SearchParamValue = string | string[] | undefined;

function firstParam(value: SearchParamValue): string {
	return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** Reads the filters from the page's search params; unknown values are dropped. */
export function parseDealFilters(
	params: Record<string, SearchParamValue>
): DealFilters {
	const filters: DealFilters = {};
	const status = firstParam(params.status);
	const source = firstParam(params.source);
	const campaign = firstParam(params.campaign);
	const country = firstParam(params.country).toUpperCase();
	if (isDealStatus(status)) {
		filters.status = status;
	}
	if (isDealSource(source)) {
		filters.source = source;
	}
	if (campaign && campaign.length <= 64) {
		filters.campaign = campaign;
	}
	if (COUNTRY_CODE.test(country)) {
		filters.country = country;
	}
	return filters;
}

/** The query string for the filters, in a fixed order; "" when none is set. */
export function dealFiltersToQuery(filters: DealFilters): string {
	const params = new URLSearchParams();
	for (const key of ["status", "campaign", "source", "country"] as const) {
		const value = filters[key];
		if (value) {
			params.set(key, value);
		}
	}
	const query = params.toString();
	return query ? `?${query}` : "";
}

/** The largest page GET /api/admin/deals serves. */
export const ADMIN_DEALS_PAGE_SIZE = 200;
/** Stop paging after this many pages (10 000 deals), so a bad total cannot loop. */
export const ADMIN_DEALS_MAX_PAGES = 50;

/**
 * The admin API filters by status and campaign itself (GET
 * /api/admin/deals?status=&campaign=&page=&limit=); source and country are
 * filtered here. The campaign filter holds a campaign id or slug.
 */
export function adminDealsPath(
	filters: Pick<DealFilters, "campaign" | "status">,
	page = 1
): string {
	const params = new URLSearchParams();
	if (filters.status) {
		params.set("status", filters.status);
	}
	if (filters.campaign) {
		params.set("campaign", filters.campaign);
	}
	params.set("page", String(page));
	params.set("limit", String(ADMIN_DEALS_PAGE_SIZE));
	return `/api/admin/deals?${params.toString()}`;
}

/**
 * The page to fetch after `page`, or null when the list is complete. The
 * API answers `{ deals, total, page, limit }`; a bare array or a missing
 * total means one page only. A short page also ends the list.
 */
export function nextDealsPage(
	response: unknown,
	page: number,
	received: number
): number | null {
	if (!response || typeof response !== "object" || Array.isArray(response)) {
		return null;
	}
	const total = (response as { total?: unknown }).total;
	if (typeof total !== "number" || received < ADMIN_DEALS_PAGE_SIZE) {
		return null;
	}
	if (page * ADMIN_DEALS_PAGE_SIZE >= total || page >= ADMIN_DEALS_MAX_PAGES) {
		return null;
	}
	return page + 1;
}

/**
 * Applies every filter. A country matches deals listed for it and deals
 * listed worldwide, the same rule as the public list; "WW" matches only
 * worldwide deals.
 */
export function filterDeals<
	T extends Pick<
		AdminDealRow,
		"campaignId" | "countries" | "source" | "status"
	>,
>(deals: readonly T[], filters: DealFilters): T[] {
	return deals.filter((deal) => {
		if (filters.status && deal.status !== filters.status) {
			return false;
		}
		if (filters.source && deal.source !== filters.source) {
			return false;
		}
		if (filters.campaign && deal.campaignId !== filters.campaign) {
			return false;
		}
		if (filters.country) {
			return (
				deal.countries.includes(filters.country) ||
				deal.countries.includes(WORLDWIDE_CODE)
			);
		}
		return true;
	});
}

// ---------------------------------------------------------------------------
// Deal actions and edit form
// ---------------------------------------------------------------------------

export type DealRejectStatus = Extract<DealStatus, "draft" | "expired">;

/** PATCH /api/admin/deals/:id body to publish a deal. */
export function publishDealPatch(): { status: "published" } {
	return { status: "published" };
}

/**
 * PATCH /api/admin/deals/:id body to reject a deal, back to draft or to
 * expired. `reject: true` lets the API set rejectedAt, so the scraper does
 * not draft the same deal again.
 */
export function rejectDealPatch(status: DealRejectStatus): {
	reject: true;
	status: DealRejectStatus;
} {
	return { reject: true, status };
}

/** Which of the selected deals a bulk action changes (skips no-ops). */
export function dealsForBulkAction(
	deals: readonly Pick<AdminDealRow, "_id" | "status">[],
	selectedIds: readonly string[],
	action: "publish" | DealRejectStatus
): string[] {
	const target: DealStatus = action === "publish" ? "published" : action;
	return deals
		.filter((deal) => selectedIds.includes(deal._id) && deal.status !== target)
		.map((deal) => deal._id);
}

export interface DealFormValues {
	affiliateUrl: string;
	category: string;
	code: string;
	countries: string[];
	dealUrl: string;
	discountPercent: string;
	/** `<input type="datetime-local">` values, in the viewer's time zone. */
	endsAt: string;
	headline: string;
	kind: DealKind;
	merchantName: string;
	merchantUrl: string;
	startsAt: string;
	status: DealStatus;
}

export type DealField = keyof DealFormValues;

/**
 * What the edit form sends with PATCH /api/admin/deals/:id. Never featured,
 * sponsorshipId, source, clicks or sourcePageUrl: featured comes from the
 * payment, the rest from the system. Never campaignId either: the API does
 * not move a deal to another campaign (its one-deal-per-link rule is per
 * campaign). An empty optional field is sent as "" so the API can clear it.
 */
export interface DealEditPatch {
	affiliateUrl: string;
	category: string;
	code: string;
	countries: string[];
	dealUrl: string;
	discountPercent: number | null;
	endsAt: string;
	headline: string;
	kind: DealKind;
	merchantName: string;
	merchantUrl: string;
	startsAt: string;
	status: DealStatus;
}

/** The form of a deal, with its dates in the time zone `zone`. */
export function dealToForm(deal: AdminDealRow, zone: string): DealFormValues {
	return {
		affiliateUrl: deal.affiliateUrl ?? "",
		category: deal.category ?? "",
		code: deal.code ?? "",
		countries: [...deal.countries],
		dealUrl: deal.dealUrl,
		discountPercent:
			deal.discountPercent === undefined ? "" : String(deal.discountPercent),
		endsAt: isoToZonedInput(deal.endsAt, zone),
		headline: deal.headline,
		kind: deal.kind,
		merchantName: deal.merchantName,
		merchantUrl: deal.merchantUrl,
		startsAt: isoToZonedInput(deal.startsAt, zone),
		status: deal.status,
	};
}

/** Merchant, headline, links and code: the text fields of the deal form. */
function validateDealText(
	values: DealFormValues,
	errors: FieldErrors<DealField>
): void {
	const headline = values.headline.trim();
	if (!values.merchantName.trim()) {
		errors.merchantName = "Enter the merchant name.";
	}
	if (!isHttpUrl(values.merchantUrl.trim())) {
		errors.merchantUrl = "Enter the merchant's http or https address.";
	}
	if (!headline) {
		errors.headline = "Enter a headline.";
	} else if (headline.length > 140) {
		errors.headline = "Keep the headline under 140 characters.";
	}
	if (!isHttpUrl(values.dealUrl.trim())) {
		errors.dealUrl = "Enter the deal's http or https address.";
	}
	const affiliateUrl = values.affiliateUrl.trim();
	if (affiliateUrl && !isHttpUrl(affiliateUrl)) {
		errors.affiliateUrl = "Enter an http or https address or leave it empty.";
	}
	if (values.code.trim().length > 40) {
		errors.code = "Keep the code under 40 characters.";
	}
}

/** "" means no discount (null); otherwise a whole number from 1 to 100. */
function parseDiscount(value: string): {
	error?: string;
	value: number | null;
} {
	const discount = value.trim();
	if (!discount) {
		return { value: null };
	}
	const parsed = Number(discount);
	if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
		return { error: "Use a whole number from 1 to 100.", value: null };
	}
	return { value: parsed };
}

function validateDealDates(
	values: DealFormValues,
	errors: FieldErrors<DealField>,
	zone: string
): { endsAt: string; startsAt: string } | null {
	const startsAt = zonedInputToIso(values.startsAt, zone);
	const endsAt = zonedInputToIso(values.endsAt, zone);
	if (!startsAt) {
		errors.startsAt = "Pick a start date and time.";
	}
	if (!endsAt) {
		errors.endsAt = "Pick an end date and time.";
	} else if (startsAt && endsAt <= startsAt) {
		errors.endsAt = "The end must be after the start.";
	}
	return startsAt && endsAt ? { endsAt, startsAt } : null;
}

/**
 * Checks the deal edit form and builds the PATCH body. `zone` is the time
 * zone the dates were typed in; the body holds them in UTC.
 */
export function validateDealForm(
	values: DealFormValues,
	zone: string
): ValidationResult<DealField, DealEditPatch> {
	const errors: FieldErrors<DealField> = {};
	validateDealText(values, errors);
	if (!isDealKind(values.kind)) {
		errors.kind = "Pick a kind.";
	}
	if (!isDealStatus(values.status)) {
		errors.status = "Pick a status.";
	}
	const discount = parseDiscount(values.discountPercent);
	if (discount.error) {
		errors.discountPercent = discount.error;
	}
	const countries = normalizeCountries(values.countries);
	if (countries.length === 0) {
		errors.countries = "Pick at least one country or Worldwide.";
	}
	const dates = validateDealDates(values, errors, zone);

	if (Object.keys(errors).length > 0 || !dates) {
		return { ok: false, errors };
	}

	return {
		ok: true,
		value: {
			affiliateUrl: values.affiliateUrl.trim(),
			category: values.category.trim(),
			code: values.code.trim(),
			countries,
			dealUrl: values.dealUrl.trim(),
			discountPercent: discount.value,
			endsAt: dates.endsAt,
			headline: values.headline.trim(),
			kind: values.kind,
			merchantName: values.merchantName.trim(),
			merchantUrl: values.merchantUrl.trim(),
			startsAt: dates.startsAt,
			status: values.status,
		},
	};
}

/**
 * The part of the PATCH body the admin changed since the form was opened, so
 * a save does not put back what somebody else changed in the meantime.
 * `value` is what validateDealForm made of `values`.
 */
export function changedDealPatch(
	deal: AdminDealRow,
	values: DealFormValues,
	value: DealEditPatch,
	zone: string
): Partial<DealEditPatch> {
	return pickFields(value, changedKeys(dealToForm(deal, zone), values));
}

/**
 * Link to the deal's card on the public page. Only published deals inside
 * their dates show there; the edit page says so next to the link.
 */
export function publicDealPreviewHref(
	deal: Pick<AdminDealRow, "_id" | "countries">,
	campaignSlug: string | undefined
): string {
	const params = new URLSearchParams();
	if (campaignSlug) {
		params.set("campaign", campaignSlug);
	}
	const country = deal.countries[0];
	if (country) {
		params.set("country", country);
	}
	const query = params.toString();
	return `/deals${query ? `?${query}` : ""}#deal-${encodeURIComponent(deal._id)}`;
}
