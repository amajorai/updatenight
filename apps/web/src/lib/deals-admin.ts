/**
 * Pure helpers for the deals admin pages (campaigns, deals, merchant
 * contacts): form values, validation, the request bodies sent to the admin
 * API and the filters of the deals list. No React and no server imports, so
 * the rules are unit tested on their own.
 *
 * Only types come from @updatenight/types. The few option lists below are
 * typed against those unions (`satisfies`), so a change of the contract
 * breaks the type check here instead of drifting silently.
 */
import type {
	Campaign,
	CampaignStatus,
	Deal,
	DealFeaturedTier,
	DealKind,
	DealSource,
	DealStatus,
	MerchantContact,
} from "@updatenight/types";

// ---------------------------------------------------------------------------
// Shared values
// ---------------------------------------------------------------------------

/** The country value of a deal or campaign that is valid everywhere. */
export const WORLDWIDE_CODE = "WW";

/** Same values as CAMPAIGN_INVITE_DAYS_BEFORE and CAMPAIGN_REMINDER_DAYS_BEFORE. */
export const INVITE_DAYS_BEFORE = 30;
export const REMINDER_DAYS_BEFORE = 7;

const DAY_MS = 86_400_000;

export const DEAL_KIND_OPTIONS = [
	{ value: "software", label: "Software" },
	{ value: "shop", label: "Shop" },
] as const satisfies readonly { label: string; value: DealKind }[];

export const DEAL_STATUS_OPTIONS = [
	{ value: "draft", label: "Draft" },
	{ value: "published", label: "Published" },
	{ value: "expired", label: "Expired" },
] as const satisfies readonly { label: string; value: DealStatus }[];

export const DEAL_SOURCE_OPTIONS = [
	{ value: "scraped", label: "Scraped" },
	{ value: "owner", label: "Owner" },
	{ value: "admin", label: "Admin" },
] as const satisfies readonly { label: string; value: DealSource }[];

export const CAMPAIGN_STATUS_OPTIONS = [
	{ value: "upcoming", label: "Upcoming" },
	{ value: "open", label: "Open" },
	{ value: "closed", label: "Closed" },
] as const satisfies readonly { label: string; value: CampaignStatus }[];

export const FEATURED_LABELS = {
	none: "Free listing",
	featured: "Featured",
	hero: "Hero",
	pass: "Deal Pass",
} as const satisfies Record<DealFeaturedTier, string>;

/** Countries offered first in the pickers: Worldwide, then Southeast Asia, then big markets. */
export const COUNTRY_OPTIONS: readonly { label: string; value: string }[] = [
	{ value: WORLDWIDE_CODE, label: "Worldwide" },
	{ value: "SG", label: "Singapore" },
	{ value: "MY", label: "Malaysia" },
	{ value: "ID", label: "Indonesia" },
	{ value: "TH", label: "Thailand" },
	{ value: "PH", label: "Philippines" },
	{ value: "VN", label: "Vietnam" },
	{ value: "BN", label: "Brunei" },
	{ value: "KH", label: "Cambodia" },
	{ value: "LA", label: "Laos" },
	{ value: "MM", label: "Myanmar" },
	{ value: "TL", label: "Timor-Leste" },
	{ value: "US", label: "United States" },
	{ value: "GB", label: "United Kingdom" },
	{ value: "AU", label: "Australia" },
	{ value: "IN", label: "India" },
	{ value: "JP", label: "Japan" },
	{ value: "DE", label: "Germany" },
];

const COUNTRY_CODE = /^[A-Z]{2}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_INPUT = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const COMBINING_MARKS = /\p{Mn}/gu;
const NON_SLUG_CHARS = /[^a-z0-9]+/g;
const EDGE_DASHES = /^-+|-+$/g;
const TRAILING_DASHES = /-+$/g;

/** A model as the admin API sends it over JSON: every Date becomes a string. */
export type Serialized<T> = {
	[K in keyof T]: T[K] extends Date
		? string
		: T[K] extends Date | undefined
			? string | undefined
			: T[K];
};

export type AdminCampaignRow = Serialized<Campaign>;
export type AdminDealRow = Serialized<Deal>;
export type AdminMerchantContactRow = Serialized<MerchantContact>;

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

export type ValidationResult<K extends string, T> =
	| { errors: FieldErrors<K>; ok: false }
	| { ok: true; value: T };

// ---------------------------------------------------------------------------
// Responses of the admin API
// ---------------------------------------------------------------------------

/**
 * The admin list routes may answer with a bare array or with the list under
 * a key (`{ campaigns: [...] }`, like the public routes). Accept both and
 * drop anything else, so a changed shape shows an empty list, not a crash.
 */
export function unwrapList<T>(response: unknown, key: string): T[] {
	if (Array.isArray(response)) {
		return response as T[];
	}
	if (response && typeof response === "object") {
		const inner = (response as Record<string, unknown>)[key];
		if (Array.isArray(inner)) {
			return inner as T[];
		}
	}
	return [];
}

/** Same for one document: `{ deal: {...} }` or the document itself. */
export function unwrapItem<T>(response: unknown, key: string): T | null {
	if (!response || typeof response !== "object") {
		return null;
	}
	const inner = (response as Record<string, unknown>)[key];
	if (inner && typeof inner === "object" && !Array.isArray(inner)) {
		return inner as T;
	}
	return "_id" in response ? (response as T) : null;
}

/**
 * A readable message for a failed admin call. serverFetch throws an
 * ApiError that carries only the HTTP status, so the status picks the text.
 */
export function adminErrorMessage(error: unknown, fallback: string): string {
	const status = (error as { status?: unknown } | null)?.status;
	switch (status) {
		case 400:
			return "The server refused these values. Check the fields and try again.";
		case 401:
		case 403:
			return "Your session cannot do this. Sign in again with an admin account.";
		case 404:
			return "Not found. It may have been removed, or the admin route is not live yet.";
		case 409:
			return "That slug or deal link is already used in this campaign.";
		default:
			return fallback;
	}
}

// ---------------------------------------------------------------------------
// Dates (UTC, so a campaign day means the same day for every admin)
// ---------------------------------------------------------------------------

function validDate(value: string | Date | undefined | null): Date | null {
	if (!value) {
		return null;
	}
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** ISO string to the value of an `<input type="date">` (UTC day). */
export function isoToDateInput(value: string | undefined | null): string {
	const date = validDate(value);
	return date ? date.toISOString().slice(0, 10) : "";
}

/** ISO string to the value of an `<input type="datetime-local">`, read as UTC. */
export function isoToDateTimeInput(value: string | undefined | null): string {
	const date = validDate(value);
	return date ? date.toISOString().slice(0, 16) : "";
}

/** "2026-12-12" to the start of that UTC day; null when not a real date. */
export function dateInputToDate(value: string): Date | null {
	const match = DATE_INPUT.exec(value.trim());
	if (!match) {
		return null;
	}
	const [, year, month, day] = match;
	const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
	// Rejects 2026-02-30 and the like, which Date.UTC rolls over.
	return date.toISOString().slice(0, 10) === value.trim() ? date : null;
}

/** "2026-12-12" to the last millisecond of that UTC day (an end date includes its day). */
export function dateInputToEndOfDay(value: string): Date | null {
	const start = dateInputToDate(value);
	return start ? new Date(start.getTime() + DAY_MS - 1) : null;
}

/** "2026-12-12T10:30" (UTC) to a Date; null when not a real date and time. */
export function dateTimeInputToDate(value: string): Date | null {
	const match = DATETIME_INPUT.exec(value.trim());
	if (!match) {
		return null;
	}
	const [, year, month, day, hour, minute] = match;
	const date = new Date(
		Date.UTC(
			Number(year),
			Number(month) - 1,
			Number(day),
			Number(hour),
			Number(minute)
		)
	);
	return date.toISOString().slice(0, 16) === value.trim() ? date : null;
}

/** "12 Dec 2026", always UTC so server and browser print the same day. */
export function formatAdminDate(value: string | undefined | null): string {
	const date = validDate(value);
	if (!date) {
		return "None";
	}
	return new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
		timeZone: "UTC",
	}).format(date);
}

/** Default invite and reminder days for a start day: 30 and 7 days before. */
export function defaultCampaignReminders(startsAt: string): {
	inviteAt: string;
	reminderAt: string;
} {
	const start = dateInputToDate(startsAt);
	if (!start) {
		return { inviteAt: "", reminderAt: "" };
	}
	return {
		inviteAt: isoToDateInput(
			new Date(start.getTime() - INVITE_DAYS_BEFORE * DAY_MS).toISOString()
		),
		reminderAt: isoToDateInput(
			new Date(start.getTime() - REMINDER_DAYS_BEFORE * DAY_MS).toISOString()
		),
	};
}

// ---------------------------------------------------------------------------
// Countries and kinds
// ---------------------------------------------------------------------------

/**
 * Upper case, trimmed, unique, known shape only. Worldwide wins: a list
 * that holds "WW" becomes just ["WW"], since WW already covers the rest.
 */
export function normalizeCountries(values: readonly string[]): string[] {
	const codes: string[] = [];
	for (const raw of values) {
		const code = raw.trim().toUpperCase();
		if (COUNTRY_CODE.test(code) && !codes.includes(code)) {
			codes.push(code);
		}
	}
	return codes.includes(WORLDWIDE_CODE) ? [WORLDWIDE_CODE] : codes;
}

/** Toggle one country in a picker value, keeping the Worldwide rule. */
export function toggleCountry(
	current: readonly string[],
	code: string
): string[] {
	const upper = code.trim().toUpperCase();
	if (current.includes(upper)) {
		return current.filter((value) => value !== upper);
	}
	if (upper === WORLDWIDE_CODE) {
		return [WORLDWIDE_CODE];
	}
	return [...current.filter((value) => value !== WORLDWIDE_CODE), upper];
}

/** "SG, MY" for a table cell; "Worldwide" for WW. */
export function formatCountries(countries: readonly string[]): string {
	if (countries.length === 0) {
		return "None";
	}
	return countries
		.map((code) => (code === WORLDWIDE_CODE ? "Worldwide" : code))
		.join(", ");
}

function isDealKind(value: string): value is DealKind {
	return DEAL_KIND_OPTIONS.some((option) => option.value === value);
}

function isDealStatus(value: string): value is DealStatus {
	return DEAL_STATUS_OPTIONS.some((option) => option.value === value);
}

function isDealSource(value: string): value is DealSource {
	return DEAL_SOURCE_OPTIONS.some((option) => option.value === value);
}

function isHttpUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:";
	} catch {
		return false;
	}
}

// ---------------------------------------------------------------------------
// Campaign form
// ---------------------------------------------------------------------------

export interface CampaignFormValues {
	countries: string[];
	description: string;
	/** `<input type="date">` values, UTC days. */
	endsAt: string;
	inviteAt: string;
	kinds: DealKind[];
	name: string;
	reminderAt: string;
	slug: string;
	startsAt: string;
	status: CampaignStatus;
}

export type CampaignField = keyof CampaignFormValues;

/** What POST /api/admin/campaigns and PATCH /api/admin/campaigns/:id get. */
export interface CampaignInput {
	countries: string[];
	description?: string;
	endsAt: string;
	inviteAt: string;
	kinds: DealKind[];
	name: string;
	reminderAt: string;
	slug: string;
	startsAt: string;
	status: CampaignStatus;
}

export const EMPTY_CAMPAIGN_FORM: CampaignFormValues = {
	countries: [WORLDWIDE_CODE],
	description: "",
	endsAt: "",
	inviteAt: "",
	kinds: ["software", "shop"],
	name: "",
	reminderAt: "",
	slug: "",
	startsAt: "",
	status: "upcoming",
};

/** "Black Friday 2026" to "black-friday-2026". */
export function slugify(value: string): string {
	return value
		.normalize("NFKD")
		.replace(COMBINING_MARKS, "")
		.toLowerCase()
		.replace(NON_SLUG_CHARS, "-")
		.replace(EDGE_DASHES, "")
		.slice(0, 80)
		.replace(TRAILING_DASHES, "");
}

export function campaignToForm(campaign: AdminCampaignRow): CampaignFormValues {
	return {
		countries: [...campaign.countries],
		description: campaign.description ?? "",
		endsAt: isoToDateInput(campaign.endsAt),
		inviteAt: isoToDateInput(campaign.inviteAt),
		kinds: [...campaign.kinds],
		name: campaign.name,
		reminderAt: isoToDateInput(campaign.reminderAt),
		slug: campaign.slug,
		startsAt: isoToDateInput(campaign.startsAt),
		status: campaign.status,
	};
}

/**
 * An invite or reminder day: the typed value, or the default when empty.
 * Must be a real day before the start.
 */
function campaignNoticeDay(
	typed: string,
	fallback: string,
	startsAt: Date | null,
	labels: { invalid: string; late: string }
): { date: Date | null; error?: string } {
	const value = typed.trim() || fallback;
	const date = value ? dateInputToDate(value) : null;
	if (typed.trim() && !date) {
		return { date, error: labels.invalid };
	}
	if (startsAt && date && date.getTime() >= startsAt.getTime()) {
		return { date, error: labels.late };
	}
	return { date };
}

interface CampaignDates {
	endsAt: Date;
	inviteAt: Date;
	reminderAt: Date;
	startsAt: Date;
}

function validateCampaignDates(
	values: CampaignFormValues,
	errors: FieldErrors<CampaignField>
): CampaignDates | null {
	const startsAt = dateInputToDate(values.startsAt);
	const endsAt = dateInputToEndOfDay(values.endsAt);
	if (!startsAt) {
		errors.startsAt = "Pick a start day.";
	}
	if (!endsAt) {
		errors.endsAt = "Pick an end day.";
	} else if (startsAt && endsAt.getTime() <= startsAt.getTime()) {
		errors.endsAt = "The end must be after the start.";
	}

	const defaults = defaultCampaignReminders(values.startsAt);
	const invite = campaignNoticeDay(
		values.inviteAt,
		defaults.inviteAt,
		startsAt,
		{
			invalid: "Pick a valid invite day.",
			late: "Invites must go out before the start.",
		}
	);
	const reminder = campaignNoticeDay(
		values.reminderAt,
		defaults.reminderAt,
		startsAt,
		{
			invalid: "Pick a valid reminder day.",
			late: "Reminders must go out before the start.",
		}
	);
	if (invite.error) {
		errors.inviteAt = invite.error;
	}
	if (reminder.error) {
		errors.reminderAt = reminder.error;
	}

	if (!(startsAt && endsAt && invite.date && reminder.date)) {
		return null;
	}
	return {
		endsAt,
		inviteAt: invite.date,
		reminderAt: reminder.date,
		startsAt,
	};
}

/**
 * Checks the campaign form and builds the request body. Rules: name and a
 * clean slug, endsAt on or after the start day (an end day runs to its last
 * millisecond, so endsAt is always after startsAt), inviteAt and reminderAt
 * before startsAt (empty means the defaults, 30 and 7 days before), at least
 * one country and one kind.
 */
export function validateCampaignForm(
	values: CampaignFormValues
): ValidationResult<CampaignField, CampaignInput> {
	const errors: FieldErrors<CampaignField> = {};
	const name = values.name.trim();
	const slug = values.slug.trim();

	if (!name) {
		errors.name = "Enter a name.";
	} else if (name.length > 120) {
		errors.name = "Keep the name under 120 characters.";
	}
	if (!SLUG.test(slug)) {
		errors.slug = "Use lower case letters, digits and single dashes.";
	}

	const dates = validateCampaignDates(values, errors);

	const countries = normalizeCountries(values.countries);
	if (countries.length === 0) {
		errors.countries = "Pick at least one country or Worldwide.";
	}
	const kinds = DEAL_KIND_OPTIONS.map((option) => option.value).filter((kind) =>
		values.kinds.includes(kind)
	);
	if (kinds.length === 0) {
		errors.kinds = "Pick at least one kind.";
	}

	if (Object.keys(errors).length > 0 || !dates) {
		return { ok: false, errors };
	}

	const description = values.description.trim();
	return {
		ok: true,
		value: {
			countries,
			...(description ? { description } : {}),
			endsAt: dates.endsAt.toISOString(),
			inviteAt: dates.inviteAt.toISOString(),
			kinds,
			name,
			reminderAt: dates.reminderAt.toISOString(),
			slug,
			startsAt: dates.startsAt.toISOString(),
			status: values.status,
		},
	};
}

// ---------------------------------------------------------------------------
// Deal counts per campaign
// ---------------------------------------------------------------------------

export type DealStatusCounts = Record<DealStatus, number>;

/** Counts deals per campaign id and status, for the campaigns list. */
export function countDealsByCampaign(
	deals: readonly Pick<AdminDealRow, "campaignId" | "status">[]
): Map<string, DealStatusCounts> {
	const counts = new Map<string, DealStatusCounts>();
	for (const deal of deals) {
		if (!isDealStatus(deal.status)) {
			continue;
		}
		const current = counts.get(deal.campaignId) ?? {
			draft: 0,
			expired: 0,
			published: 0,
		};
		current[deal.status] += 1;
		counts.set(deal.campaignId, current);
	}
	return counts;
}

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
	/** `<input type="datetime-local">` values, read as UTC. */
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

export function dealToForm(deal: AdminDealRow): DealFormValues {
	return {
		affiliateUrl: deal.affiliateUrl ?? "",
		category: deal.category ?? "",
		code: deal.code ?? "",
		countries: [...deal.countries],
		dealUrl: deal.dealUrl,
		discountPercent:
			deal.discountPercent === undefined ? "" : String(deal.discountPercent),
		endsAt: isoToDateTimeInput(deal.endsAt),
		headline: deal.headline,
		kind: deal.kind,
		merchantName: deal.merchantName,
		merchantUrl: deal.merchantUrl,
		startsAt: isoToDateTimeInput(deal.startsAt),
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
	errors: FieldErrors<DealField>
): { endsAt: Date; startsAt: Date } | null {
	const startsAt = dateTimeInputToDate(values.startsAt);
	const endsAt = dateTimeInputToDate(values.endsAt);
	if (!startsAt) {
		errors.startsAt = "Pick a start date and time.";
	}
	if (!endsAt) {
		errors.endsAt = "Pick an end date and time.";
	} else if (startsAt && endsAt.getTime() <= startsAt.getTime()) {
		errors.endsAt = "The end must be after the start.";
	}
	return startsAt && endsAt ? { endsAt, startsAt } : null;
}

/** Checks the deal edit form and builds the PATCH body. */
export function validateDealForm(
	values: DealFormValues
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
	const dates = validateDealDates(values, errors);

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
			endsAt: dates.endsAt.toISOString(),
			headline: values.headline.trim(),
			kind: values.kind,
			merchantName: values.merchantName.trim(),
			merchantUrl: values.merchantUrl.trim(),
			startsAt: dates.startsAt.toISOString(),
			status: values.status,
		},
	};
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

// ---------------------------------------------------------------------------
// Merchant contacts
// ---------------------------------------------------------------------------

/** The only change admin may make to a contact: mark it opted out. */
export function optOutContactPatch(): { optedOut: true } {
	return { optedOut: true };
}

export type ContactFilter = "all" | "reachable" | "opted-out" | "bounced";

/**
 * "reachable" leaves out opted-out, bounced and complained contacts, the
 * same contacts the invite job must skip.
 */
export function filterContacts<
	T extends Pick<
		AdminMerchantContactRow,
		"bounced" | "complained" | "optedOut"
	>,
>(contacts: readonly T[], filter: ContactFilter): T[] {
	switch (filter) {
		case "opted-out":
			return contacts.filter((contact) => contact.optedOut);
		case "bounced":
			return contacts.filter((contact) => contact.bounced);
		case "reachable":
			return contacts.filter(
				(contact) =>
					!(contact.optedOut || contact.bounced || contact.complained)
			);
		default:
			return [...contacts];
	}
}
