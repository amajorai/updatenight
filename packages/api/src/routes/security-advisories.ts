import { zValidator } from "@hono/zod-validator";
import {
	ADVISORY_ECOSYSTEMS,
	ADVISORY_MAX_PAGE,
	ADVISORY_SEVERITIES,
	type AdvisoryEntry,
	type AdvisoryPackage,
	type AdvisorySeverity,
	type PublicSecurityAdvisory,
	parseAdvisoryEntry,
} from "@updatenight/types/security-advisories";
import { Hono } from "hono";
import { z } from "zod";
import { connectedDb } from "../lib/connected-db.ts";
import { anyFieldContains } from "../lib/keyword-search.ts";
import { findPage } from "../lib/paged-find.ts";
import {
	admitKeywordSearch,
	publicWriteIdentity,
	SearchLimitError,
} from "../lib/public-writes.ts";
import { searchLimited } from "../lib/search-limit-answer.ts";
import type { AppEnv } from "../types.ts";

/**
 * The public list of security advisories, newest first. It reads what the
 * security feed stored and asks no other service.
 */
export const ADVISORIES_PAGE_SIZE = 20;
const ADVISORY_URL = "https://github.com/advisories/";

const securityAdvisories = new Hono<AppEnv>();

const listQuery = z.object({
	severity: z.enum(ADVISORY_SEVERITIES).optional().catch(undefined),
	ecosystem: z.enum(ADVISORY_ECOSYSTEMS).optional().catch(undefined),
	// "1": only advisories about software in the directory.
	affected: z.enum(["1"]).optional().catch(undefined),
	// "tool:acme-editor": only advisories about this entry.
	entry: z
		.string()
		.transform((text) => parseAdvisoryEntry(text) ?? undefined)
		.optional()
		.catch(undefined),
	q: z.string().trim().max(100).optional().catch(undefined),
	// A page after the last one is an empty page, never the first page again:
	// a caller that reads until a page is empty must come to an end.
	page: z.coerce
		.number()
		.int()
		.min(1)
		.transform((page) => Math.min(page, ADVISORY_MAX_PAGE))
		.catch(1)
		.default(1),
});

export type AdvisoryListQuery = z.infer<typeof listQuery>;

/** The database filter of a query. Withdrawn advisories never list. */
export function advisoryListFilter(
	query: AdvisoryListQuery
): Record<string, unknown> {
	const filter: Record<string, unknown> = { withdrawnAt: null };
	if (query.severity) {
		filter.severity = query.severity;
	}
	if (query.ecosystem) {
		filter.ecosystems = query.ecosystem;
	}
	if (query.affected) {
		filter["entries.0"] = { $exists: true };
	}
	if (query.entry) {
		filter.entries = { $elemMatch: query.entry };
	}
	if (query.q) {
		filter.$or = anyFieldContains(query.q, [
			"title",
			"summary",
			"cveId",
			"ghsaId",
			"packages.name",
		]);
	}
	return filter;
}

export interface AdvisoryRow {
	cveId?: string | null;
	entries?: AdvisoryEntry[];
	exploited?: boolean;
	ghsaId: string;
	packages?: AdvisoryPackage[];
	publishedAt: Date;
	references?: string[];
	score?: number | null;
	severity: AdvisorySeverity;
	sourceRepo?: string | null;
	summary?: string;
	title: string;
	updatedAt: Date;
}

/** A stored advisory as the list answers it, field by field. */
export function publicAdvisory(row: AdvisoryRow): PublicSecurityAdvisory {
	return {
		cveId: row.cveId ?? null,
		entries: (row.entries ?? []).map(({ kind, name, slug }) => ({
			kind,
			name,
			slug,
		})),
		exploited: row.exploited === true,
		id: row.ghsaId,
		packages: (row.packages ?? []).map(
			({ affected, ecosystem, fixed, name }) => ({
				affected,
				ecosystem,
				fixed,
				name,
			})
		),
		publishedAt: row.publishedAt.toISOString(),
		references: row.references ?? [],
		score: row.score ?? null,
		severity: row.severity,
		sourceRepo: row.sourceRepo ?? null,
		summary: row.summary ?? "",
		title: row.title,
		updatedAt: row.updatedAt.toISOString(),
		url: `${ADVISORY_URL}${row.ghsaId}`,
	};
}

// GET /security-advisories lists them a page at a time. A search costs more
// than the plain list, so it shares the limit per caller of the other
// keyword searches.
securityAdvisories.get("/", zValidator("query", listQuery), async (c) => {
	const query = c.req.valid("query");
	if (query.q) {
		try {
			await admitKeywordSearch(
				publicWriteIdentity(c.req.raw.headers, c.get("user")?.id ?? null)
			);
		} catch (error) {
			if (error instanceof SearchLimitError) {
				return searchLimited(c, error.reason, error.retryAfterSeconds);
			}
			throw error;
		}
	}
	const { SecurityAdvisory } = await connectedDb();
	const page = await findPage<AdvisoryRow>(
		SecurityAdvisory,
		advisoryListFilter(query),
		{ publishedAt: -1, _id: -1 },
		{ limit: ADVISORIES_PAGE_SIZE, page: query.page }
	);
	c.header("Cache-Control", "public, max-age=300");
	return c.json({ ...page, items: page.items.map(publicAdvisory) });
});

export { securityAdvisories };
