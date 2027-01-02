import type { EntryBrand } from "@updatenight/types/entry";
import {
	ALTERNATIVES_LIMIT,
	categoryFromName,
	isAlternativesIndexable,
	type LandingKind,
	rankAlternatives,
	selectSimilar,
} from "@updatenight/types/landings";
import { toEntryBrand } from "./entry-brands.ts";

/**
 * Data of the programmatic landing pages, built from published entries only.
 * The route loads the rows; everything here is pure so it can be tested
 * without a database.
 */

/**
 * What the card of an entry shows on top of the landing fields: its picture,
 * its GitHub stars and its marks. The same fields a catalog list answers.
 */
const LANDING_CARD_FIELDS =
	"ogImage logo sponsored featured github.pushedAt github.stars github.starsCheckedAt";

/** Fields a category landing reads of each entry. */
export const CATEGORY_LANDING_FIELDS = `kind slug name tagline pricing repoUrl brandId categories tags publishedAt uniqueViewCount ${LANDING_CARD_FIELDS}`;

/** Fields an alternatives page reads of each entry. */
export const ALTERNATIVES_FIELDS = `kind slug name tagline pricing repoUrl brandId categories tags publishedAt status ${LANDING_CARD_FIELDS}`;

/** Fields a landing page reads of each publisher: its name and its card. */
export const LANDING_BRAND_FIELDS = "name slug logo verified";

export interface LandingEntryRow {
	_id?: unknown;
	brandId?: unknown;
	categories?: string[] | null;
	featured?: boolean | null;
	github?: {
		pushedAt?: Date | string | null;
		stars?: number | null;
		starsCheckedAt?: Date | string | null;
	} | null;
	kind?: string;
	logo?: string | null;
	name?: string;
	ogImage?: string | null;
	pricing?: string;
	publishedAt?: Date | string | null;
	repoUrl?: string | null;
	slug?: string;
	sponsored?: boolean | null;
	status?: string;
	tagline?: string | null;
	tags?: string[] | null;
	uniqueViewCount?: number | null;
}

export interface LandingBrandRow {
	_id: unknown;
	logo?: string | null;
	name?: string;
	slug?: string;
	verified?: boolean | null;
}

/**
 * An entry of a landing page. The fields from `_id` to `sponsored` are the
 * ones of a catalog list item, so the page draws the same card as the
 * directory; each is left out when the entry does not have it.
 */
export interface LandingEntry {
	_id?: string;
	brand?: EntryBrand;
	categories: string[];
	featured?: boolean;
	github?: { pushedAt?: string; stars?: number };
	hasRepo: boolean;
	logo?: string;
	name: string;
	ogImage?: string;
	openSource: boolean;
	pricing: string;
	publishedAt: string | null;
	publisher: Publisher;
	repoUrl?: string;
	slug: string;
	sponsored?: boolean;
	tagline: string;
}

export interface LandingCount {
	count: number;
	name: string;
	slug: string;
}

export function timeOf(value: Date | string | null | undefined): number {
	if (!value) {
		return 0;
	}
	const time = new Date(value).getTime();
	return Number.isNaN(time) ? 0 : time;
}

export function isoOf(value: Date | string | null | undefined): string | null {
	const time = timeOf(value);
	return time ? new Date(time).toISOString() : null;
}

/**
 * The date the facts of a page stand for: the newest star check or addition
 * among its entries. Null when none of them has a date.
 */
export function factsDate(rows: readonly LandingEntryRow[]): string | null {
	const newest = Math.max(
		0,
		...rows.flatMap((row) => [
			timeOf(row.github?.starsCheckedAt),
			timeOf(row.publishedAt),
		])
	);
	return newest ? new Date(newest).toISOString() : null;
}

export type Publisher = { name: string; slug: string } | null;

/** Publisher of a row by its brandId, from the brands loaded with it. */
export function publisherLookup(
	brands: LandingBrandRow[]
): (row: LandingEntryRow) => Publisher {
	const byId = new Map(
		brands
			.filter((brand) => brand.name && brand.slug)
			.map((brand) => [
				String(brand._id),
				{ name: brand.name as string, slug: brand.slug as string },
			])
	);
	return (row) =>
		row.brandId ? (byId.get(String(row.brandId)) ?? null) : null;
}

/** The maker of a row as a card shows it, from the brands loaded with it. */
export function makerLookup(
	brands: LandingBrandRow[]
): (row: LandingEntryRow) => EntryBrand | undefined {
	const byId = new Map(
		brands.flatMap((brand) =>
			brand.name && brand.slug
				? [
						[
							String(brand._id),
							toEntryBrand({ ...brand, name: brand.name, slug: brand.slug }),
						] as const,
					]
				: []
		)
	);
	return (row) => (row.brandId ? byId.get(String(row.brandId)) : undefined);
}

/** The GitHub facts of a row that a card shows; undefined without any. */
function githubOf(row: LandingEntryRow): LandingEntry["github"] {
	const pushedAt = isoOf(row.github?.pushedAt);
	const stars = row.github?.stars;
	const hasStars =
		typeof stars === "number" && Number.isFinite(stars) && stars >= 0;
	if (!(pushedAt || hasStars)) {
		return;
	}
	return {
		...(pushedAt ? { pushedAt } : {}),
		...(hasStars ? { stars } : {}),
	};
}

/**
 * The fields of a catalog list item a card needs on top of the landing
 * fields. Empty for a row without an id, which no card can save or share.
 */
function cardFields(
	row: LandingEntryRow,
	maker: EntryBrand | undefined
): Partial<LandingEntry> {
	if (!row._id) {
		return {};
	}
	const github = githubOf(row);
	return {
		_id: String(row._id),
		...(maker ? { brand: maker } : {}),
		...(row.featured ? { featured: true } : {}),
		...(github ? { github } : {}),
		...(row.logo ? { logo: row.logo } : {}),
		...(row.ogImage ? { ogImage: row.ogImage } : {}),
		...(row.repoUrl ? { repoUrl: row.repoUrl } : {}),
		...(row.sponsored ? { sponsored: true } : {}),
	};
}

/**
 * The public card of an entry on a landing page: only fields the entry
 * really has. Categories outside the taxonomy are left out.
 */
export function toLandingEntry(
	row: LandingEntryRow,
	publisher: Publisher,
	maker?: EntryBrand
): LandingEntry {
	return {
		...cardFields(row, maker),
		slug: row.slug as string,
		name: row.name as string,
		tagline: row.tagline ?? "",
		pricing: row.pricing ?? "unknown",
		openSource: row.pricing === "open-source",
		hasRepo: typeof row.repoUrl === "string" && row.repoUrl.length > 0,
		categories: (row.categories ?? []).filter((name) =>
			Boolean(categoryFromName(name))
		),
		publishedAt: isoOf(row.publishedAt),
		publisher,
	};
}

/** One alternative and the tags it shares with the entry of the page. */
export interface AlternativeEntry extends LandingEntry {
	shared: string[];
}

export interface AlternativesLanding {
	count: number;
	entry: LandingEntry;
	indexable: boolean;
	items: AlternativeEntry[];
	kind: LandingKind;
	/** Entries of the same categories, when there are too few alternatives. */
	similar: LandingEntry[];
	/** The date of the newest fact on the page. */
	updatedAt: string | null;
}

/** The most tags an alternative is said to share. */
const SHARED_TAGS_LIMIT = 3;

/**
 * The alternatives of an entry from the published rows of its kind that share
 * a category with it. The rule and the order are the shared ones of
 * rankAlternatives, so the page and the sitemap always agree.
 */
export function pickAlternatives(
	entry: LandingEntryRow,
	kind: LandingKind,
	rows: LandingEntryRow[]
) {
	const target = { ...entry, kind };
	const named = rows.filter((row) => typeof row.name === "string");
	const all = rankAlternatives(target, named);
	const taken = new Set(all.map((item) => item.candidate.slug));
	return {
		count: all.length,
		shown: all.slice(0, ALTERNATIVES_LIMIT),
		similar: isAlternativesIndexable(all.length)
			? []
			: selectSimilar(
					target,
					named.filter((row) => !taken.has(row.slug))
				),
	};
}

/** The alternatives page of an entry from what pickAlternatives chose. */
export function buildAlternativesLanding(input: {
	brands: LandingBrandRow[];
	entry: LandingEntryRow;
	kind: LandingKind;
	picked: ReturnType<typeof pickAlternatives>;
}): AlternativesLanding {
	const publisherOf = publisherLookup(input.brands);
	const makerOf = makerLookup(input.brands);
	const entryOf = (row: LandingEntryRow) =>
		toLandingEntry(row, publisherOf(row), makerOf(row));
	const { count, shown, similar } = input.picked;
	return {
		kind: input.kind,
		entry: entryOf(input.entry),
		count,
		indexable: isAlternativesIndexable(count),
		items: shown.map(({ candidate, match }) => ({
			...entryOf(candidate),
			shared: match.shared.slice(0, SHARED_TAGS_LIMIT),
		})),
		similar: similar.map(entryOf),
		updatedAt: factsDate([input.entry, ...shown.map((item) => item.candidate)]),
	};
}
