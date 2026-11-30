import { CATALOG_CATEGORIES, type CatalogCategory } from "./taxonomy.ts";

/**
 * Rules of the programmatic landing pages (category landings and
 * "alternatives to X"). The API uses them to list the index-worthy pages in
 * the sitemap and the web app uses them to render and to set robots, so both
 * sides always agree on which page is thin.
 */

/** Entry kinds that get category landings and alternatives pages. */
export const LANDING_KINDS = ["tool", "skill", "mcp"] as const;
export type LandingKind = (typeof LANDING_KINDS)[number];

/** Site path of the list of each landing kind. */
export const LANDING_LIST_PATHS: Record<LandingKind, string> = {
	tool: "/tools",
	skill: "/skills",
	mcp: "/mcp",
};

/** A category landing with fewer published entries is not indexed. */
export const CATEGORY_LANDING_MIN_ENTRIES = 5;

/**
 * A category landing that holds this share of every published entry of its
 * kind or more repeats the plain list (every MCP server is in "MCP"), so it
 * is not indexed either.
 */
export const CATEGORY_LANDING_MAX_SHARE = 0.9;

/** An alternatives page with fewer real alternatives is not indexed. */
export const ALTERNATIVES_MIN = 3;

/** The most alternatives one page lists. */
export const ALTERNATIVES_LIMIT = 24;

export function isLandingKind(value: string): value is LandingKind {
	return (LANDING_KINDS as readonly string[]).includes(value);
}

export interface LandingCategory {
	name: CatalogCategory;
	slug: string;
}

const SLUG_TRIM_RE = /^-+|-+$/g;
const SLUG_INVALID_RE = /[^a-z0-9]+/g;

/**
 * The taxonomy category of a category slug from a URL, or null when the slug
 * names no category. Case, surrounding spaces, URL encoding and stray
 * separators do not matter: "AI%20Agents", "ai_agents" and "ai-agents" are
 * the same category.
 */
export function categoryFromSlug(input: string): LandingCategory | null {
	let decoded = input;
	try {
		decoded = decodeURIComponent(input);
	} catch {
		// A malformed escape stays as it is and simply matches nothing.
	}
	const slug = decoded
		.toLowerCase()
		.replace(SLUG_INVALID_RE, "-")
		.replace(SLUG_TRIM_RE, "");
	const found = CATALOG_CATEGORIES.find((category) => category.slug === slug);
	return found ? { name: found.name, slug: found.slug } : null;
}

/** The taxonomy category of a stored category name, or null for any other. */
export function categoryFromName(name: string): LandingCategory | null {
	const found = CATALOG_CATEGORIES.find((category) => category.name === name);
	return found ? { name: found.name, slug: found.slug } : null;
}

/** Site path of the category landing of one kind. */
export function categoryLandingPath(kind: LandingKind, slug: string): string {
	return `${LANDING_LIST_PATHS[kind]}/category/${slug}`;
}

/** Site path of the alternatives page of one entry. */
export function alternativesPath(kind: LandingKind, slug: string): string {
	return `${LANDING_LIST_PATHS[kind]}/${encodeURIComponent(slug)}/alternatives`;
}

/**
 * Whether a category landing has enough of its own content to be indexed:
 * at least CATEGORY_LANDING_MIN_ENTRIES published entries, and not (almost)
 * the whole list of its kind. Without a known kind total only the minimum
 * counts.
 */
export function isCategoryLandingIndexable(
	count: number,
	kindTotal?: number | null
): boolean {
	if (!Number.isFinite(count) || count < CATEGORY_LANDING_MIN_ENTRIES) {
		return false;
	}
	if (typeof kindTotal === "number" && kindTotal > 0) {
		return count / kindTotal < CATEGORY_LANDING_MAX_SHARE;
	}
	return true;
}

/** Whether an alternatives page lists enough real alternatives to index. */
export function isAlternativesIndexable(count: number): boolean {
	return count >= ALTERNATIVES_MIN;
}

/** The fields alternatives are chosen from. Any of them may be missing. */
export interface AlternativeCandidate {
	categories?: readonly string[] | null;
	kind?: string | null;
	publishedAt?: string | Date | null;
	slug?: string | null;
	status?: string | null;
	tags?: readonly string[] | null;
}

function listOf(value: readonly string[] | null | undefined): string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

function sharedCount(a: readonly string[], b: readonly string[]): number {
	const set = new Set(a);
	return new Set(b.filter((item) => set.has(item))).size;
}

function timeOf(value: string | Date | null | undefined): number {
	if (!value) {
		return 0;
	}
	const time = new Date(value).getTime();
	return Number.isNaN(time) ? 0 : time;
}

/**
 * Whether a candidate is a real alternative to the target: a published entry
 * of the same kind (an entry without a status counts as published, since the
 * public API only sends published ones), not the target itself, sharing at
 * least one category with it.
 */
export function isAlternative(
	target: AlternativeCandidate,
	candidate: AlternativeCandidate
): boolean {
	if (!(candidate.slug && target.slug) || candidate.slug === target.slug) {
		return false;
	}
	if (candidate.kind && target.kind && candidate.kind !== target.kind) {
		return false;
	}
	if (candidate.status && candidate.status !== "published") {
		return false;
	}
	return (
		sharedCount(listOf(target.categories), listOf(candidate.categories)) > 0
	);
}

/**
 * The alternatives of an entry, best first: most shared categories, then most
 * shared tags, then newest, then by slug, so the order never depends on the
 * order the candidates came in. Each slug appears once.
 */
export function selectAlternatives<T extends AlternativeCandidate>(
	target: AlternativeCandidate,
	candidates: readonly T[],
	limit = ALTERNATIVES_LIMIT
): T[] {
	const targetCategories = listOf(target.categories);
	const targetTags = listOf(target.tags);
	const seen = new Set<string>();
	const scored: { candidate: T; categories: number; tags: number }[] = [];
	for (const candidate of candidates) {
		if (!isAlternative(target, candidate)) {
			continue;
		}
		const slug = candidate.slug as string;
		if (seen.has(slug)) {
			continue;
		}
		seen.add(slug);
		scored.push({
			candidate,
			categories: sharedCount(targetCategories, listOf(candidate.categories)),
			tags: sharedCount(targetTags, listOf(candidate.tags)),
		});
	}
	scored.sort(
		(a, b) =>
			b.categories - a.categories ||
			b.tags - a.tags ||
			timeOf(b.candidate.publishedAt) - timeOf(a.candidate.publishedAt) ||
			(a.candidate.slug as string).localeCompare(b.candidate.slug as string)
	);
	return scored.slice(0, Math.max(0, limit)).map((item) => item.candidate);
}

/**
 * How many real alternatives every entry has, keyed "<kind>/<slug>", for a
 * whole catalog at once (the sitemap). Same rule as isAlternative.
 */
export function countAlternatives(
	entries: readonly AlternativeCandidate[]
): Map<string, number> {
	const published = entries.filter(
		(entry) =>
			entry.slug &&
			entry.kind &&
			(!entry.status || entry.status === "published")
	);
	const byCategory = new Map<string, Set<string>>();
	for (const entry of published) {
		for (const category of new Set(listOf(entry.categories))) {
			const key = `${entry.kind}|${category}`;
			const slugs = byCategory.get(key) ?? new Set<string>();
			slugs.add(entry.slug as string);
			byCategory.set(key, slugs);
		}
	}
	const counts = new Map<string, number>();
	for (const entry of published) {
		const others = new Set<string>();
		for (const category of listOf(entry.categories)) {
			for (const slug of byCategory.get(`${entry.kind}|${category}`) ?? []) {
				if (slug !== entry.slug) {
					others.add(slug);
				}
			}
		}
		counts.set(`${entry.kind}/${entry.slug}`, others.size);
	}
	return counts;
}
