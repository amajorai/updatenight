/**
 * Shared values, types, API response helpers, dates and countries of the
 * deals admin helpers. Re-exported from deals-admin.ts; import from there.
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

export const COUNTRY_CODE = /^[A-Z]{2}$/;
const DATE_INPUT = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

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

export function isDealKind(value: string): value is DealKind {
	return DEAL_KIND_OPTIONS.some((option) => option.value === value);
}

export function isDealStatus(value: string): value is DealStatus {
	return DEAL_STATUS_OPTIONS.some((option) => option.value === value);
}

export function isDealSource(value: string): value is DealSource {
	return DEAL_SOURCE_OPTIONS.some((option) => option.value === value);
}

export function isHttpUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:";
	} catch {
		return false;
	}
}
