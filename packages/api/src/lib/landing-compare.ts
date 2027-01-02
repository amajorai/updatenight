import {
	comparisonReadings,
	comparisonSlug,
	isComparison,
} from "@updatenight/types/landing-compare";
import { closeness, matchFacts } from "@updatenight/types/landing-match";
import {
	ALTERNATIVES_FIELDS,
	factsDate,
	type LandingBrandRow,
	type LandingEntry,
	type LandingEntryRow,
	makerLookup,
	publisherLookup,
	toLandingEntry,
} from "./landings.ts";

/** Data of a page that puts two tools side by side, from their listings. */

/** Fields a comparison reads of each tool. */
export const COMPARE_FIELDS = `${ALTERNATIVES_FIELDS} description homepageUrl pricingNotes body.keyFeatures body.limitations body.useCases`;

export interface CompareRow extends LandingEntryRow {
	body?: {
		keyFeatures?: string[] | null;
		limitations?: string | null;
		useCases?: string | null;
	} | null;
	description?: string | null;
	homepageUrl?: string | null;
	pricingNotes?: string | null;
}

export interface CompareSide extends LandingEntry {
	description: string;
	homepageUrl?: string;
	keyFeatures: string[];
	limitations: string;
	pricingNotes: string;
	useCases: string;
}

export interface CompareLanding {
	a: CompareSide;
	b: CompareSide;
	/** The address part of the page, the same for both orders. */
	pair: string;
	/** The tags that make the two alternatives. */
	shared: string[];
	updatedAt: string | null;
}

/**
 * The two rows a pair from an address means, in the order of the page, or
 * null when they are not both there or cannot be compared.
 */
export function pickComparison(
	pair: string,
	rows: readonly CompareRow[]
): [CompareRow, CompareRow] | null {
	const bySlug = new Map(rows.map((row) => [row.slug, row]));
	for (const [left, right] of comparisonReadings(pair)) {
		const a = bySlug.get(left < right ? left : right);
		const b = bySlug.get(left < right ? right : left);
		if (a && b && isComparison(a, b)) {
			return [a, b];
		}
	}
	return null;
}

/** The comparison of two rows with the brands loaded for them. */
export function buildComparison(
	rows: [CompareRow, CompareRow],
	brands: LandingBrandRow[]
): CompareLanding {
	const publisherOf = publisherLookup(brands);
	const makerOf = makerLookup(brands);
	const sideOf = (row: CompareRow): CompareSide => ({
		...toLandingEntry(row, publisherOf(row), makerOf(row)),
		description: row.description ?? "",
		...(row.homepageUrl ? { homepageUrl: row.homepageUrl } : {}),
		keyFeatures: row.body?.keyFeatures ?? [],
		limitations: row.body?.limitations ?? "",
		pricingNotes: row.pricingNotes ?? "",
		useCases: row.body?.useCases ?? "",
	});
	const [a, b] = rows;
	return {
		a: sideOf(a),
		b: sideOf(b),
		pair: comparisonSlug(String(a.slug), String(b.slug)),
		shared: closeness(matchFacts(a), matchFacts(b))?.shared ?? [],
		updatedAt: factsDate(rows),
	};
}
