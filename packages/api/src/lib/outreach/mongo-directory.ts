/**
 * What outreach reads from our own directory (Mongo): entries, their
 * claims and categories. Views are never quoted: the view log is not
 * bot-filtered, so views30d is always null and the email uses the
 * template without a number (TARGETING section 8).
 */
import { isObjectId } from "@updatenight/db/object-id";
import type {
	DirectoryEntry,
	OutreachDirectory,
} from "@updatenight/scraper/outreach/directory";
import type { FinderSource } from "@updatenight/scraper/outreach/finder";
import {
	categoryFromName,
	categoryFromSlug,
} from "@updatenight/types/landings";
import { normalizeCategory } from "@updatenight/types/taxonomy";
import { connectedDb } from "../connected-db.ts";
import { domainUrlPattern } from "./domain.ts";

/** Entry kinds with a public page outreach can link to. */
export const OUTREACH_ENTRY_KINDS = ["tool", "skill", "mcp"] as const;

const PATH_KINDS: Record<string, string> = {
	tools: "tool",
	skills: "skill",
	mcp: "mcp",
};
const LISTING_PATH_RE = /^\/(tools|skills|mcp)\/([a-z0-9][a-z0-9-]*)\/?$/i;
const ENTRY_FIELDS = {
	_id: 1,
	brandId: 1,
	categories: 1,
	homepageUrl: 1,
	kind: 1,
	name: 1,
	slug: 1,
	status: 1,
} as const;
const HTTPS_URL_RE = /^https:\/\//i;
const REGEX_SPECIAL_RE = /[.*+?^${}()|[\]\\]/g;

// biome-ignore lint/suspicious/noExplicitAny: lean Mongo rows are untyped.
type Row = Record<string, any>;

function firstCategory(
	categories: unknown
): { name: string; slug: string } | null {
	if (!Array.isArray(categories)) {
		return null;
	}
	for (const value of categories) {
		const found = typeof value === "string" ? categoryFromName(value) : null;
		if (found) {
			return found;
		}
	}
	return null;
}

/** The kind and slug a listing URL on our own site points at. */
export function parseListingUrl(
	listingUrl: string,
	siteUrl: string
): { kind: string; slug: string } | null {
	try {
		const url = new URL(listingUrl);
		if (url.origin !== new URL(siteUrl).origin) {
			return null;
		}
		const match = LISTING_PATH_RE.exec(url.pathname);
		const kind = match?.[1] ? PATH_KINDS[match[1].toLowerCase()] : undefined;
		const slug = match?.[2]?.toLowerCase();
		return kind && slug && slug !== "category" ? { kind, slug } : null;
	} catch {
		return null;
	}
}

export async function mongoOutreachDirectory(siteUrl: string): Promise<{
	directory: OutreachDirectory;
	finderSource: FinderSource;
}> {
	const { Brand, BrandClaim, Entry, OutreachTarget } = await connectedDb();

	async function claimedBrandIds(brandIds: unknown[]): Promise<Set<string>> {
		const ids = [...new Set(brandIds.filter(Boolean).map(String))];
		if (ids.length === 0) {
			return new Set();
		}
		const [owned, claims] = await Promise.all([
			Brand.find(
				{ _id: { $in: ids }, orgId: { $nin: [null, ""] } },
				{ _id: 1 }
			).lean(),
			BrandClaim.find(
				{ brandId: { $in: ids }, status: "approved" },
				{ brandId: 1 }
			).lean(),
		]);
		return new Set([
			...(owned as Row[]).map((row) => String(row._id)),
			...(claims as Row[]).map((row) => String(row.brandId)),
		]);
	}

	function toEntry(row: Row, claimed: Set<string>): DirectoryEntry {
		const category = firstCategory(row.categories);
		return {
			categoryName: category?.name ?? null,
			categorySlug: category?.slug ?? null,
			claimed: row.brandId ? claimed.has(String(row.brandId)) : false,
			homepageUrl: row.homepageUrl ?? null,
			id: String(row._id),
			kind: row.kind,
			name: row.name,
			published: row.status === "published",
			slug: row.slug,
		};
	}

	async function entryFrom(row: Row | null): Promise<DirectoryEntry | null> {
		if (!row) {
			return null;
		}
		return toEntry(row, await claimedBrandIds([row.brandId]));
	}

	const directory: OutreachDirectory = {
		category(value) {
			const name = normalizeCategory(value);
			return (
				categoryFromSlug(value) ??
				categoryFromName(value) ??
				(name ? categoryFromName(name) : null)
			);
		},
		async entryByListingUrl(listingUrl) {
			const parsed = parseListingUrl(listingUrl, siteUrl);
			if (!parsed) {
				return null;
			}
			return entryFrom(
				(await Entry.findOne(parsed, ENTRY_FIELDS).lean()) as Row | null
			);
		},
		async entryById(id) {
			if (!isObjectId(id)) {
				return null;
			}
			return entryFrom(
				(await Entry.findById(id, ENTRY_FIELDS).lean()) as Row | null
			);
		},
		async isListed({ domain, name }) {
			const exactName = new RegExp(
				`^${name.trim().replace(REGEX_SPECIAL_RE, "\\$&")}$`,
				"i"
			);
			const found = await Entry.exists({
				status: "published",
				$or: [
					{ homepageUrl: { $regex: domainUrlPattern(domain) } },
					{ name: exactName },
				],
			});
			return Boolean(found);
		},
		views30d() {
			return Promise.resolve(null);
		},
	};

	const finderSource: FinderSource = {
		async p1Entries(cursor, limit) {
			const query: Row = {
				status: "published",
				kind: { $in: [...OUTREACH_ENTRY_KINDS] },
				homepageUrl: { $regex: HTTPS_URL_RE },
			};
			if (cursor && isObjectId(cursor)) {
				query._id = { $gt: cursor };
			}
			const rows = (await Entry.find(query, ENTRY_FIELDS)
				.sort({ _id: 1 })
				.limit(limit * 3)
				.lean()) as Row[];
			const claimed = await claimedBrandIds(rows.map((row) => row.brandId));
			return rows
				.map((row) => toEntry(row, claimed))
				.filter((entry) => !entry.claimed)
				.slice(0, limit);
		},
		async domainTargeted(domain) {
			return Boolean(await OutreachTarget.exists({ domain }));
		},
	};

	return { directory, finderSource };
}
