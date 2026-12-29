import {
	ADVISORY_ECOSYSTEMS,
	ADVISORY_SEVERITIES,
	type AdvisoryEcosystem,
	type AdvisoryPackage,
	type AdvisorySeverity,
} from "@updatenight/types/security-advisories";
import { z } from "zod";
import {
	type FeedFetch,
	failureOf,
	plainFetch,
	readJson,
} from "./feed-fetch.ts";
import { markdownSummary, plainLine, webAddress } from "./feed-text.ts";
import { repositoryUrl } from "./match.ts";

/**
 * The reviewed advisories of the GitHub Advisory Database, oldest change
 * first, so a run that stops half way goes on from its last page. Withdrawn
 * ones come in the same list with `withdrawn_at` set.
 * https://docs.github.com/en/rest/security-advisories/global-advisories
 */
const API_URL = "https://api.github.com/advisories";
const API_VERSION = "2026-03-10";
const PER_PAGE = 100;
const TIMEOUT_MS = 20_000;
const MAX_PAGE_BYTES = 16 * 1024 * 1024;

const MAX_PACKAGES = 20;
const MAX_REFERENCES = 5;
const TITLE_MAX = 300;
const SUMMARY_MAX = 400;
const NAME_MAX = 214;
const VERSIONS_MAX = 200;
const URL_MAX = 500;
const GHSA_ID = /^GHSA(?:-[0-9a-z]{4}){3}$/;
const CVE_ID = /^CVE-\d{4}-\d{4,}$/;
const NEXT_LINK = /<([^<>]+)>;\s*rel="next"/;
const MILLISECONDS = /\.\d{3}Z$/;

const cvss = z.object({ score: z.number().min(0).max(10).nullish() }).nullish();

const advisorySchema = z.object({
	ghsa_id: z.string().regex(GHSA_ID),
	cve_id: z.string().regex(CVE_ID).nullish().catch(null),
	summary: z.string().min(1),
	description: z.string().nullish(),
	severity: z.enum(ADVISORY_SEVERITIES).catch("unknown"),
	source_code_location: z.string().nullish(),
	references: z.array(z.string()).nullish().catch(null),
	published_at: z.coerce.date(),
	updated_at: z.coerce.date(),
	withdrawn_at: z.string().nullish(),
	vulnerabilities: z
		.array(
			z.object({
				package: z
					.object({ ecosystem: z.string(), name: z.string().nullish() })
					.nullish(),
				vulnerable_version_range: z.string().nullish(),
				first_patched_version: z.string().nullish().catch(null),
			})
		)
		.nullish(),
	cvss_severities: z
		.object({ cvss_v3: cvss, cvss_v4: cvss })
		.nullish()
		.catch(null),
});

type RawAdvisory = z.infer<typeof advisorySchema>;

/** An advisory as it is stored, before the matching to entries. */
export interface FeedAdvisory {
	cveId: string | null;
	ghsaId: string;
	packages: AdvisoryPackage[];
	publishedAt: Date;
	references: string[];
	score: number | null;
	severity: AdvisorySeverity;
	sourceRepo: string | null;
	summary: string;
	title: string;
	updatedAt: Date;
	withdrawnAt: Date | null;
}

function ecosystemOf(value: string): AdvisoryEcosystem {
	return ADVISORY_ECOSYSTEMS.find((known) => known === value) ?? "other";
}

function packagesOf(raw: RawAdvisory): AdvisoryPackage[] {
	const packages: AdvisoryPackage[] = [];
	for (const item of raw.vulnerabilities ?? []) {
		const name = plainLine(item.package?.name ?? "", NAME_MAX);
		if (!(item.package && name)) {
			continue;
		}
		packages.push({
			affected: plainLine(item.vulnerable_version_range ?? "", VERSIONS_MAX),
			ecosystem: ecosystemOf(item.package.ecosystem),
			fixed: plainLine(item.first_patched_version ?? "", VERSIONS_MAX),
			name,
		});
	}
	return packages.slice(0, MAX_PACKAGES);
}

/** The newer score when there is one. The feed writes "no score" as 0. */
function scoreOf(raw: RawAdvisory): number | null {
	return (
		raw.cvss_severities?.cvss_v4?.score ||
		raw.cvss_severities?.cvss_v3?.score ||
		null
	);
}

/** The date an advisory was taken back. A date that cannot be read counts. */
function withdrawnOf(raw: RawAdvisory): Date | null {
	if (!raw.withdrawn_at) {
		return null;
	}
	const at = new Date(raw.withdrawn_at);
	return Number.isNaN(at.getTime()) ? raw.updated_at : at;
}

/** One advisory of the feed as plain fields, or null when it is not one. */
export function readAdvisory(value: unknown): FeedAdvisory | null {
	const parsed = advisorySchema.safeParse(value);
	if (!parsed.success) {
		return null;
	}
	const raw = parsed.data;
	const title = plainLine(raw.summary, TITLE_MAX);
	if (!title) {
		return null;
	}
	const references = (raw.references ?? [])
		.map((reference) => webAddress(reference, URL_MAX))
		.filter((reference) => reference !== null);
	return {
		cveId: raw.cve_id ?? null,
		ghsaId: raw.ghsa_id,
		packages: packagesOf(raw),
		publishedAt: raw.published_at,
		references: [...new Set(references)].slice(0, MAX_REFERENCES),
		score: scoreOf(raw),
		severity: raw.severity,
		sourceRepo: repositoryUrl(raw.source_code_location ?? null),
		summary: markdownSummary(raw.description ?? "", SUMMARY_MAX),
		title,
		updatedAt: raw.updated_at,
		withdrawnAt: withdrawnOf(raw),
	};
}

/** The first page of the advisories changed at or after `since`. */
export function advisoriesUrl(since: Date): string {
	const url = new URL(API_URL);
	url.search = new URLSearchParams({
		direction: "asc",
		per_page: String(PER_PAGE),
		sort: "updated",
		type: "reviewed",
		updated: `>=${since.toISOString().replace(MILLISECONDS, "Z")}`,
	}).toString();
	return url.toString();
}

/** The next page, only when it is one of the same list. */
export function nextPageUrl(link: string | null): string | null {
	const next = NEXT_LINK.exec(link ?? "")?.[1];
	return next?.startsWith(`${API_URL}?`) ? next : null;
}

export type AdvisoryPage =
	| {
			advisories: FeedAdvisory[];
			next: string | null;
			ok: true;
			/** Items that were not readable advisories. */
			skipped: number;
	  }
	| { ok: false; reason: string; retryAt: Date | null };

/** When GitHub answers again after a limit, or null when it does not say. */
function retryTime(response: Response, now: number): Date | null {
	const seconds = Number(response.headers.get("retry-after"));
	if (seconds > 0) {
		return new Date(now + seconds * 1000);
	}
	const reset = Number(response.headers.get("x-ratelimit-reset"));
	return reset > 0 && response.headers.get("x-ratelimit-remaining") === "0"
		? new Date(reset * 1000)
		: null;
}

/** Reads one page. A failure is an answer too; this never throws. */
export async function fetchAdvisoryPage(
	url: string,
	token: string | null,
	fetchPage: FeedFetch = plainFetch,
	now: number = Date.now()
): Promise<AdvisoryPage> {
	try {
		const response = await fetchPage(url, {
			headers: {
				Accept: "application/vnd.github+json",
				"User-Agent": "node",
				"X-GitHub-Api-Version": API_VERSION,
				...(token ? { Authorization: `Bearer ${token}` } : {}),
			},
			redirect: "error",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok) {
			await response.body?.cancel();
			return {
				ok: false,
				reason: `GitHub answered ${response.status}`,
				retryAt: retryTime(response, now),
			};
		}
		const body = await readJson(response, MAX_PAGE_BYTES);
		if (!Array.isArray(body)) {
			return {
				ok: false,
				reason: "GitHub sent no list of advisories",
				retryAt: null,
			};
		}
		const advisories = body
			.map(readAdvisory)
			.filter((advisory) => advisory !== null);
		return {
			advisories,
			next: nextPageUrl(response.headers.get("link")),
			ok: true,
			skipped: body.length - advisories.length,
		};
	} catch (error) {
		return {
			ok: false,
			reason: `GitHub gave no answer (${failureOf(error)})`,
			retryAt: null,
		};
	}
}
