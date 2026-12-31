import {
	ADVISORY_ECOSYSTEMS,
	ADVISORY_MAX_PAGE,
	ADVISORY_SEVERITIES,
	ADVISORY_SEVERITY_LABELS,
	type AdvisoryEcosystem,
	type AdvisoryPackage,
	type AdvisorySeverity,
	type PublicSecurityAdvisory,
	parseAdvisoryEntry,
} from "@updatenight/types/security-advisories";

/**
 * The address and words of the security incidents page. Every filter lives
 * in the address (/security?severity=high&ecosystem=npm), so a filtered list
 * can be shared and Back and Forward keep it.
 */
export const SECURITY_PATH = "/security";
/** The longest search text, as the API reads it. */
export const SECURITY_QUERY_MAX = 100;
const ENTRY_MAX = 220;

export interface SecurityFilters {
	/** Only advisories about software in the directory. */
	affected: boolean;
	ecosystem: AdvisoryEcosystem | null;
	/** Only advisories about this entry, as "tool:acme-editor". */
	entry: string | null;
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
	const page = Number(text(params.page, 5));
	const entry = text(params.entry, ENTRY_MAX);
	return {
		affected: text(params.affected, 1) === "1",
		ecosystem: oneOf(ADVISORY_ECOSYSTEMS, text(params.ecosystem, 20)),
		entry: parseAdvisoryEntry(entry) ? entry : null,
		page:
			Number.isInteger(page) && page > 1
				? Math.min(page, ADVISORY_MAX_PAGE)
				: 1,
		q: text(params.q, SECURITY_QUERY_MAX),
		severity: oneOf(ADVISORY_SEVERITIES, text(params.severity, 20)),
	};
}

/** The filters as a query, empty ones and the first page left out. */
export function securityQuery(filters: SecurityFilters): URLSearchParams {
	const query = new URLSearchParams();
	for (const name of ["q", "severity", "ecosystem", "entry"] as const) {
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
	return Math.min(ADVISORY_MAX_PAGE, Math.max(1, Math.ceil(total / limit)));
}

type EntryAdvisory = Pick<
	PublicSecurityAdvisory,
	"exploited" | "packages" | "severity"
>;

/** Where the fix of a whole advisory is, in a few words. */
function fixText({ packages }: Pick<EntryAdvisory, "packages">): string {
	const fixes = new Set(packages.map(({ fixed }) => fixed));
	const [first] = fixes;
	if (!first && fixes.size <= 1) {
		return "no fix named yet";
	}
	if (fixes.has("")) {
		return "not fixed in every version yet";
	}
	return fixes.size === 1 ? `fixed in ${first}` : "fixed in newer versions";
}

/** The line on the page of an entry with known security problems. */
export function entrySecurityText(
	total: number,
	newest: EntryAdvisory
): { detail: string; title: string } {
	const detail = [
		ADVISORY_SEVERITY_LABELS[newest.severity],
		...(newest.exploited ? ["used in real attacks"] : []),
		fixText(newest),
	].join(", ");
	return total === 1
		? { detail, title: "1 known security problem" }
		: {
				detail: `Newest: ${detail}`,
				title: `${total} known security problems`,
			};
}

/** What the versions of a package say: "< 1.2.3, fixed in 1.2.3". */
export function packageVersions({
	affected,
	fixed,
}: Pick<AdvisoryPackage, "affected" | "fixed">): string {
	const fix = fixed ? `fixed in ${fixed}` : "no fix named yet";
	return affected ? `${affected}, ${fix}` : fix;
}
