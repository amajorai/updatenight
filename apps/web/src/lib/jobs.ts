import {
	JOB_REMOTE,
	JOB_REMOTE_LABELS,
	JOB_ROLES,
	type JobMatch,
	type JobRemote,
	type JobRole,
	type PublicJob,
} from "@updatenight/types/jobs";

/**
 * The job board's address and words. Every filter lives in the address
 * (/jobs?role=design&remote=remote), so a filtered list can be shared and
 * Back and Forward keep it.
 */

export const JOBS_PATH = "/jobs";

export interface JobFilters {
	location: string;
	page: number;
	q: string;
	remote: JobRemote | null;
	role: JobRole | null;
	stack: string;
}

export type JobSearchParams = Record<string, string | string[] | undefined>;

/** The longest text each filter takes, as the API reads it. */
export const JOB_FILTER_MAX = { location: 80, q: 100, stack: 40 } as const;
const MAX_PAGE = 50;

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
export function parseJobFilters(params: JobSearchParams): JobFilters {
	const page = Number(text(params.page, 4));
	return {
		location: text(params.location, JOB_FILTER_MAX.location),
		page: Number.isInteger(page) && page > 1 ? Math.min(page, MAX_PAGE) : 1,
		q: text(params.q, JOB_FILTER_MAX.q),
		remote: oneOf(JOB_REMOTE, text(params.remote, 20)),
		role: oneOf(JOB_ROLES, text(params.role, 20)),
		stack: text(params.stack, JOB_FILTER_MAX.stack),
	};
}

/** The filters as a query, empty ones and the first page left out. */
export function jobsQuery(filters: JobFilters): URLSearchParams {
	const query = new URLSearchParams();
	for (const name of ["q", "role", "remote", "location", "stack"] as const) {
		const value = filters[name];
		if (value) {
			query.set(name, value);
		}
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
export function jobsHref(
	filters: JobFilters,
	change: Partial<JobFilters> = {}
): string {
	const query = jobsQuery({ ...filters, page: 1, ...change });
	return query.size > 0 ? `${JOBS_PATH}?${query.toString()}` : JOBS_PATH;
}

/** Whether any filter is on. The page number is not a filter. */
export function hasJobFilters(filters: JobFilters): boolean {
	return jobsQuery({ ...filters, page: 1 }).size > 0;
}

export function jobPath(slug: string): string {
	return `${JOBS_PATH}/${encodeURIComponent(slug)}`;
}

/** Where the work happens, in a few words: "Remote · Europe", "Berlin". */
export function jobPlace(job: Pick<PublicJob, "location" | "remote">): string {
	const how = JOB_REMOTE_LABELS[job.remote];
	return job.location ? `${how} · ${job.location}` : how;
}

const WEB_ADDRESS = /^https?:\/\//i;

/**
 * The apply link: the web form when the job has one, else a mail. The team
 * typed both, so any other kind of link is dropped and the mail address
 * cannot add fields of its own to the mail.
 */
export function applyHref(
	job: Pick<PublicJob, "applyEmail" | "applyUrl" | "title">
): string | null {
	if (job.applyUrl && WEB_ADDRESS.test(job.applyUrl)) {
		return job.applyUrl;
	}
	if (!job.applyEmail) {
		return null;
	}
	const address = encodeURIComponent(job.applyEmail).replaceAll("%40", "@");
	return `mailto:${address}?subject=${encodeURIComponent(job.title)}`;
}

/** How many pages a list of this many jobs has, as far as the API goes. */
export function jobPages(total: number, limit: number): number {
	return Math.min(MAX_PAGE, Math.max(1, Math.ceil(total / limit)));
}

/** What GET /api/jobs/:slug answers. */
export interface JobPageData {
	/** Whether the viewer runs the team that posted it. */
	canEdit: boolean;
	job: PublicJob;
	/** Null for a signed-out viewer and one who is not open to work. */
	match: Omit<JobMatch, "job"> | null;
	/** The team's id, only for someone who may edit the job. */
	teamId?: string;
}

/** What GET /api/jobs/matches answers. */
export interface JobMatches {
	hasProfile: boolean;
	matches: JobMatch[];
	openToWork: boolean;
}

/** One of the viewer's teams, from GET /api/jobs/posting-teams. */
export interface PostingTeam {
	canPost: boolean;
	id: string;
	name: string;
	role: string;
	slug: string;
	verified: boolean;
}

/** The settings tab of a team where its jobs or its domains are. */
export function teamSettingsPath(
	slug: string,
	tab: "domains" | "jobs"
): string {
	return `/org/${encodeURIComponent(slug)}?tab=${tab}`;
}

/**
 * Where "Post a job" leads: the jobs of the first team that may post, else
 * the domains of a team the viewer runs, else the list of their teams.
 */
export function postJobTarget(teams: readonly PostingTeam[]): {
	href: string;
	step: "post" | "team" | "verify";
} {
	const ready = teams.find((team) => team.canPost);
	if (ready) {
		return { href: teamSettingsPath(ready.slug, "jobs"), step: "post" };
	}
	const mine = teams.find(
		(team) => team.role === "owner" || team.role === "admin"
	);
	return mine
		? { href: teamSettingsPath(mine.slug, "domains"), step: "verify" }
		: { href: "/settings/organizations", step: "team" };
}
