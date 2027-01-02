import { type Closeness, closeness, matchFacts } from "./landing-match.ts";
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

/** The most loosely related entries shown where there are too few close ones. */
export const SIMILAR_LIMIT = 6;

export function isLandingKind(value: string): value is LandingKind {
	return (LANDING_KINDS as readonly string[]).includes(value);
}

export interface LandingCategory {
	name: CatalogCategory;
	slug: string;
}

const SLUG_TRIM_RE = /^-|-$/g;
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
	github?: { stars?: number | null } | null;
	kind?: string | null;
	name?: string | null;
	publishedAt?: string | Date | null;
	slug?: string | null;
	status?: string | null;
	tagline?: string | null;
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

function sharedCategories(
	a: AlternativeCandidate,
	b: AlternativeCandidate
): number {
	return sharedCount(listOf(a.categories), listOf(b.categories));
}

function starsOf(entry: AlternativeCandidate): number {
	const stars = entry.github?.stars;
	return typeof stars === "number" && Number.isFinite(stars) ? stars : 0;
}

/** Slugs in one fixed order, whatever the language of the machine is. */
function compareSlugs(a: AlternativeCandidate, b: AlternativeCandidate) {
	const [left, right] = [String(a.slug), String(b.slug)];
	if (left === right) {
		return 0;
	}
	return left < right ? -1 : 1;
}

/**
 * Whether a candidate stands on the same shelf as the target: a published
 * entry of the same kind (an entry without a status counts as published,
 * since the public API only sends published ones), not the target itself,
 * sharing at least one category with it.
 */
function isNeighbour(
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
	return sharedCategories(target, candidate) > 0;
}

/**
 * Whether a candidate is a real alternative to the target: a neighbour (same
 * kind, published, a category in common) that is also close to it by its tags
 * and by what both say of themselves. See closeness in landing-match.ts.
 */
export function isAlternative(
	target: AlternativeCandidate,
	candidate: AlternativeCandidate
): boolean {
	return (
		isNeighbour(target, candidate) &&
		closeness(matchFacts(target), matchFacts(candidate)) !== null
	);
}

export interface RankedAlternative<T> {
	candidate: T;
	match: Closeness;
}

/** The neighbours of an entry, each slug once. */
function neighboursOf<T extends AlternativeCandidate>(
	target: AlternativeCandidate,
	candidates: readonly T[]
): T[] {
	const bySlug = new Map<string, T>();
	for (const candidate of candidates) {
		const slug = candidate.slug ?? "";
		if (!bySlug.has(slug) && isNeighbour(target, candidate)) {
			bySlug.set(slug, candidate);
		}
	}
	return [...bySlug.values()];
}

/**
 * Every real alternative of an entry with what they have in common, closest
 * first: the strength of the match, then all tags and categories in common,
 * then GitHub stars, then the slug, so the order never depends on the order
 * the candidates came in.
 */
export function rankAlternatives<T extends AlternativeCandidate>(
	target: AlternativeCandidate,
	candidates: readonly T[]
): RankedAlternative<T>[] {
	const facts = matchFacts(target);
	return neighboursOf(target, candidates)
		.flatMap((candidate) => {
			const match = closeness(facts, matchFacts(candidate));
			return match
				? [
						{
							candidate,
							categories: sharedCategories(target, candidate),
							match,
						},
					]
				: [];
		})
		.sort(
			(a, b) =>
				b.match.score - a.match.score ||
				b.match.common - a.match.common ||
				b.categories - a.categories ||
				starsOf(b.candidate) - starsOf(a.candidate) ||
				compareSlugs(a.candidate, b.candidate)
		)
		.map(({ candidate, match }) => ({ candidate, match }));
}

/** The closest alternatives of an entry, in the order of rankAlternatives. */
export function selectAlternatives<T extends AlternativeCandidate>(
	target: AlternativeCandidate,
	candidates: readonly T[],
	limit = ALTERNATIVES_LIMIT
): T[] {
	return rankAlternatives(target, candidates)
		.slice(0, Math.max(0, limit))
		.map((item) => item.candidate);
}

/**
 * Entries of the same categories for an entry with too few real
 * alternatives: most categories in common first, then tags, then stars. They
 * are never called alternatives.
 */
export function selectSimilar<T extends AlternativeCandidate>(
	target: AlternativeCandidate,
	candidates: readonly T[],
	limit = SIMILAR_LIMIT
): T[] {
	const tags = listOf(target.tags);
	return neighboursOf(target, candidates)
		.map((candidate) => ({
			candidate,
			categories: sharedCategories(target, candidate),
			tags: sharedCount(tags, listOf(candidate.tags)),
		}))
		.sort(
			(a, b) =>
				b.categories - a.categories ||
				b.tags - a.tags ||
				starsOf(b.candidate) - starsOf(a.candidate) ||
				compareSlugs(a.candidate, b.candidate)
		)
		.slice(0, Math.max(0, limit))
		.map((item) => item.candidate);
}

export interface ClosePair<T> {
	a: T;
	b: T;
	match: Closeness;
}

/**
 * Every pair of alternatives in a whole catalog, each pair once. Two entries
 * without a telling tag in common can never be close, so only entries that
 * share one are compared.
 */
export function closePairs<T extends AlternativeCandidate>(
	entries: readonly T[]
): ClosePair<T>[] {
	const byTag = new Map<string, number[]>();
	const known = entries.map((entry) => matchFacts(entry));
	const pairs: ClosePair<T>[] = [];
	for (const [index, entry] of entries.entries()) {
		const facts = known[index] as (typeof known)[number];
		const earlier = new Set<number>();
		for (const key of facts.telling.keys()) {
			const sharing = byTag.get(key) ?? [];
			for (const other of sharing) {
				earlier.add(other);
			}
			sharing.push(index);
			byTag.set(key, sharing);
		}
		for (const other of earlier) {
			const candidate = entries[other] as T;
			const match =
				isNeighbour(entry, candidate) && isNeighbour(candidate, entry)
					? closeness(known[other] as (typeof known)[number], facts)
					: null;
			if (match) {
				pairs.push({ a: candidate, b: entry, match });
			}
		}
	}
	return pairs;
}

/** The key of an entry in countAlternatives. */
export function alternativesKey(entry: AlternativeCandidate): string {
	return `${entry.kind}/${entry.slug}`;
}

/**
 * How many real alternatives every published entry has, keyed
 * "<kind>/<slug>", for a whole catalog at once (the sitemap). Same rule as
 * isAlternative.
 */
export function countAlternatives(
	entries: readonly AlternativeCandidate[]
): Map<string, number> {
	const counts = new Map<string, number>();
	for (const entry of entries) {
		if (
			entry.slug &&
			entry.kind &&
			(!entry.status || entry.status === "published")
		) {
			counts.set(alternativesKey(entry), 0);
		}
	}
	for (const { a, b } of closePairs(entries)) {
		for (const entry of [a, b]) {
			const key = alternativesKey(entry);
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
	}
	return counts;
}
