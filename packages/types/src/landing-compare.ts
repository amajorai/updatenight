import { isReadingList } from "./landing-match.ts";
import {
	type AlternativeCandidate,
	type ClosePair,
	closePairs,
	isAlternative,
} from "./landings.ts";

/**
 * Side by side pages of two tools. Only a small set is indexed: pairs that
 * are close alternatives and that both have enough facts to compare. The API
 * puts that set in the sitemap and the web app reads the same set for robots.
 */

/** The list of every comparison, and the folder of their pages. */
export const COMPARISONS_PATH = "/tools/compare";
/** The most comparisons that are indexed. */
export const COMPARISONS_LIMIT = 150;
/** The most of them that one tool is in. */
export const COMPARISONS_PER_ENTRY = 4;
/** Fewer GitHub stars than this, and too few people know the tool. */
export const COMPARISON_MIN_STARS = 1000;

const TAGLINE_MIN = 20;
/** How strong a match two tools need, see Closeness.score. */
const SCORE_MIN = 3;
const SEPARATOR = "-vs-";
const KNOWN_PRICING = new Set(["free", "freemium", "open-source", "paid"]);

/** Pairs people really search for. They come first, if they still fit. */
const SEARCHED_PAIRS: readonly string[] = ["atomic-chat-vs-unsloth"];

export interface ComparableEntry extends AlternativeCandidate {
	brandId?: unknown;
	github?: { pushedAt?: Date | string | null; stars?: number | null } | null;
	pricing?: string | null;
}

/** The address part of a pair. The same for both orders. */
export function comparisonSlug(a: string, b: string): string {
	return (a < b ? [a, b] : [b, a]).join(SEPARATOR);
}

/** Site path of the one page that compares two tools. */
export function comparisonPath(pair: string): string {
	return `${COMPARISONS_PATH}/${encodeURIComponent(pair)}`;
}

/**
 * The two slugs a pair from an address can mean. Mostly one reading; more
 * when a slug has "-vs-" in itself.
 */
export function comparisonReadings(pair: string): [string, string][] {
	const parts = pair.toLowerCase().split(SEPARATOR);
	return parts.slice(1).flatMap((_, index): [string, string][] => {
		const a = parts.slice(0, index + 1).join(SEPARATOR);
		const b = parts.slice(index + 1).join(SEPARATOR);
		return a && b && a !== b ? [[a, b]] : [];
	});
}

/** Whether a tool has the facts a comparison shows. */
export function isComparable(entry: ComparableEntry): boolean {
	return (
		entry.kind === "tool" &&
		(!entry.status || entry.status === "published") &&
		KNOWN_PRICING.has(entry.pricing ?? "") &&
		(entry.github?.stars ?? 0) >= COMPARISON_MIN_STARS &&
		Boolean(entry.github?.pushedAt) &&
		Boolean(entry.brandId) &&
		(entry.tagline ?? "").trim().length >= TAGLINE_MIN &&
		!isReadingList(entry)
	);
}

/** Whether two tools can be put side by side at all. */
export function isComparison(a: ComparableEntry, b: ComparableEntry): boolean {
	return isComparable(a) && isComparable(b) && isAlternative(a, b);
}

function smallerStars(pair: ClosePair<ComparableEntry>): number {
	return Math.min(pair.a.github?.stars ?? 0, pair.b.github?.stars ?? 0);
}

export interface SelectedComparison<T> {
	a: T;
	b: T;
	pair: string;
}

/**
 * The indexed comparisons of a whole catalog: the searched pairs, then the
 * close pairs whose less known tool has the most GitHub stars, with at most
 * COMPARISONS_PER_ENTRY pages for one tool. `a` is the tool the address names
 * first.
 */
export function selectComparisons<T extends ComparableEntry>(
	entries: readonly T[],
	limit = COMPARISONS_LIMIT
): SelectedComparison<T>[] {
	const ranked = closePairs(entries.filter(isComparable))
		.map((item) => ({
			item,
			pair: comparisonSlug(String(item.a.slug), String(item.b.slug)),
			stars: smallerStars(item),
		}))
		.map((found) => ({
			...found,
			searched: SEARCHED_PAIRS.includes(found.pair),
		}))
		.filter((found) => found.searched || found.item.match.score >= SCORE_MIN)
		.sort(
			(x, y) =>
				Number(y.searched) - Number(x.searched) ||
				y.stars - x.stars ||
				(x.pair < y.pair ? -1 : 1)
		);
	const used = new Map<string, number>();
	const chosen: SelectedComparison<T>[] = [];
	for (const { item, pair } of ranked) {
		if (chosen.length >= limit) {
			break;
		}
		const [a, b] =
			String(item.a.slug) < String(item.b.slug)
				? [item.a, item.b]
				: [item.b, item.a];
		const counts = [a, b].map((entry) => used.get(String(entry.slug)) ?? 0);
		if (counts.some((count) => count >= COMPARISONS_PER_ENTRY)) {
			continue;
		}
		for (const entry of [a, b]) {
			used.set(String(entry.slug), (used.get(String(entry.slug)) ?? 0) + 1);
		}
		chosen.push({ a, b, pair });
	}
	return chosen;
}
