import {
	ADVISORY_ECOSYSTEMS,
	ADVISORY_SEVERITIES,
	type AdvisoryEcosystem,
	type AdvisoryPackage,
	type AdvisorySeverity,
} from "@updatenight/types/security-advisories";

/**
 * The address and words of the security incidents page. Every filter lives
 * in the address (/security?severity=high&ecosystem=npm), so a filtered list
 * can be shared and Back and Forward keep it.
 */
export const SECURITY_PATH = "/security";
/** The longest search text, as the API reads it. */
export const SECURITY_QUERY_MAX = 100;
const MAX_PAGE = 50;

export interface SecurityFilters {
	/** Only advisories about software in the directory. */
	affected: boolean;
	ecosystem: AdvisoryEcosystem | null;
	page: number;
	q: string;
	severity: AdvisorySeverity | null;
}

export type SecuritySearchParams = Record<
	string,
	string | string[] | undefined
>;

function text(value: string | string[] | undefined, max: number): string {
	const first = Array.isArray(value) ? value[0] : value;
	return (first ?? "").trim().slice(0, max);
}

function oneOf<T extends string>(
	allowed: readonly T[],
	value: string
): T | null {
	return allowed.find((item) => item === value) ?? null;
}

/** The filters of an address. Anything it does not know is left out. */
export function parseSecurityFilters(
	params: SecuritySearchParams
): SecurityFilters {
	const page = Number(text(params.page, 4));
	return {
		affected: text(params.affected, 1) === "1",
		ecosystem: oneOf(ADVISORY_ECOSYSTEMS, text(params.ecosystem, 20)),
		page: Number.isInteger(page) && page > 1 ? Math.min(page, MAX_PAGE) : 1,
		q: text(params.q, SECURITY_QUERY_MAX),
		severity: oneOf(ADVISORY_SEVERITIES, text(params.severity, 20)),
	};
}

/** The filters as a query, empty ones and the first page left out. */
export function securityQuery(filters: SecurityFilters): URLSearchParams {
	const query = new URLSearchParams();
	for (const name of ["q", "severity", "ecosystem"] as const) {
		const value = filters[name];
		if (value) {
			query.set(name, value);
		}
	}
	if (filters.affected) {
		query.set("affected", "1");
	}
	if (filters.page > 1) {
		query.set("page", String(filters.page));
	}
	return query;
}

/**
 * The address of the list with some filters changed. A changed filter starts
 * again at the first page unless the change names one.
 */
export function securityHref(
	filters: SecurityFilters,
	change: Partial<SecurityFilters> = {}
): string {
	const query = securityQuery({ ...filters, page: 1, ...change });
	return query.size > 0
		? `${SECURITY_PATH}?${query.toString()}`
		: SECURITY_PATH;
}

/** Whether any filter is on. The page number is not a filter. */
export function hasSecurityFilters(filters: SecurityFilters): boolean {
	return securityQuery({ ...filters, page: 1 }).size > 0;
}

/** How many pages a list of this many has, as far as the API goes. */
export function securityPages(total: number, limit: number): number {
	return Math.min(MAX_PAGE, Math.max(1, Math.ceil(total / limit)));
}

/** What the versions of a package say: "< 1.2.3, fixed in 1.2.3". */
export function packageVersions({
	affected,
	fixed,
}: Pick<AdvisoryPackage, "affected" | "fixed">): string {
	const fix = fixed ? `fixed in ${fixed}` : "no fix named yet";
	return affected ? `${affected}, ${fix}` : fix;
}
