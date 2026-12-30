import {
	DEFAULT_INSIGHT_RANGE,
	type InsightPostSort,
	type InsightPostType,
	type InsightRange,
	isInsightRange,
} from "@updatenight/types/account-insights";

/** The addresses of the Insights pages and what they read. */

const LEADING_AT = /^@+/;

export const INSIGHTS_PATH = "/insights";

export const insightPostPath = (id: string) =>
	`${INSIGHTS_PATH}/posts/${encodeURIComponent(id)}`;

export const STAFF_INSIGHTS_PATH = "/admin/insights";

export const staffInsightsPath = (handle: string) =>
	`${STAFF_INSIGHTS_PATH}/${encodeURIComponent(handle)}`;

/** A handle as staff typed it or as the address holds it: "@Ada" is "ada". */
export function typedHandle(value: string | string[] | undefined): string {
	const typed = (Array.isArray(value) ? value[0] : value) ?? "";
	let handle = typed;
	try {
		handle = decodeURIComponent(typed);
	} catch {
		// a lone percent sign: the text itself is the handle
	}
	return handle.trim().replace(LEADING_AT, "").toLowerCase();
}

/** The range in an address, or null when it names none. */
export function insightRangeIn(
	value: string | string[] | undefined
): InsightRange | null {
	const range = Array.isArray(value) ? value[0] : value;
	return isInsightRange(range) ? range : null;
}

export const insightRangeOf = (value: string | string[] | undefined) =>
	insightRangeIn(value) ?? DEFAULT_INSIGHT_RANGE;

export const insightRangeHref = (basePath: string, range: InsightRange) =>
	`${basePath}?range=${range}`;

/** Where the old stats address leads: the same range on the Insights page. */
export function insightsFromStats(days: string | string[] | undefined): string {
	const range = insightRangeIn(days);
	return range ? insightRangeHref(INSIGHTS_PATH, range) : INSIGHTS_PATH;
}

/** The API path of the own numbers, or of anyone's for staff. */
export function insightsApiPath(
	range: InsightRange,
	timeZone: string | undefined,
	staffHandle?: string
): string {
	const query = new URLSearchParams({ range });
	if (timeZone) {
		query.set("tz", timeZone);
	}
	const base = staffHandle
		? `/api/account-insights/staff/${encodeURIComponent(staffHandle)}`
		: "/api/account-insights";
	return `${base}?${query}`;
}

export interface InsightListFilter {
	sort: InsightPostSort;
	type: InsightPostType;
}

export const DEFAULT_LIST_FILTER: InsightListFilter = {
	sort: "latest",
	type: "posts",
};

/** A saved list choice, with the usual one for what it does not hold. */
export function listFilterOf(saved: string | null): InsightListFilter {
	let value: unknown;
	try {
		value = JSON.parse(saved ?? "");
	} catch {
		return DEFAULT_LIST_FILTER;
	}
	const { sort, type } = (value ?? {}) as Record<string, unknown>;
	return {
		sort: sort === "views" ? "views" : "latest",
		type: type === "replies" ? "replies" : "posts",
	};
}

export function insightPostsApiPath(
	{ sort, type }: InsightListFilter,
	q: string,
	page: number
): string {
	const query = new URLSearchParams({ page: String(page), sort, type });
	if (q) {
		query.set("q", q);
	}
	return `/api/account-insights/posts?${query}`;
}
