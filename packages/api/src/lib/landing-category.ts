import { isReadingList } from "@updatenight/types/landing-match";
import {
	categoryFromName,
	isCategoryLandingIndexable,
	type LandingCategory,
	type LandingKind,
} from "@updatenight/types/landings";
import {
	factsDate,
	isoOf,
	type LandingBrandRow,
	type LandingCount,
	type LandingEntry,
	type LandingEntryRow,
	makerLookup,
	publisherLookup,
	timeOf,
	toLandingEntry,
} from "./landings.ts";

/**
 * Data of a category landing ("Best AI agent tools"): its entries in a stated
 * order and the facts its intro and its answers are written from. Pure, so it
 * can be tested without a database.
 */

/** The most entries a category landing lists. */
export const CATEGORY_LANDING_LIMIT = 60;
/** The most publishers, related categories and newest entries it names. */
export const CATEGORY_LANDING_TOP = 5;
export const CATEGORY_LANDING_RELATED = 8;
export const CATEGORY_LANDING_NEWEST = 3;
/** The entries named as the ones with the most GitHub stars. */
const TOP_STARS = 3;

const DAY_MS = 86_400_000;
/** Without a push for this long, a project comes after the kept up ones. */
const ACTIVE_DAYS = 365;
const MONTH_DAYS = 30;
/** Where a course or a list of links is what people look for. */
const LEARNING_SLUG = "learning";

/** Counts of a whole category, for its intro and its answers. */
export interface CategoryFacts {
	free: number;
	freemium: number;
	openSource: number;
	paid: number;
	/** The first entries of the ranking, with their stars. */
	topStars: { name: string; slug: string; stars: number }[];
	updatedAt: string | null;
	/** Entries whose repository had a push in the last 30 days. */
	updatedLastMonth: number;
	withStars: number;
}

export interface CategoryLanding {
	category: LandingCategory;
	count: number;
	facts: CategoryFacts;
	indexable: boolean;
	items: LandingEntry[];
	kind: LandingKind;
	kindTotal: number;
	newest: { name: string; publishedAt: string; slug: string }[];
	publishers: LandingCount[];
	related: LandingCount[];
}

function compareCounts(a: LandingCount, b: LandingCount): number {
	return b.count - a.count || a.name.localeCompare(b.name);
}

function starsOf(row: LandingEntryRow): number | null {
	const stars = row.github?.stars;
	return typeof stars === "number" && Number.isFinite(stars) && stars >= 0
		? stars
		: null;
}

function pushedWithin(row: LandingEntryRow, days: number, now: Date): boolean {
	const pushed = timeOf(row.github?.pushedAt);
	return pushed > 0 && now.getTime() - pushed <= days * DAY_MS;
}

/**
 * Whether an entry is ranked by its stars: a project with a public repository
 * and a push in the last year. Lists of links and courses are no tools, so
 * they only count under Learning.
 */
function isRanked(row: LandingEntryRow, categorySlug: string, now: Date) {
	return (
		starsOf(row) !== null &&
		pushedWithin(row, ACTIVE_DAYS, now) &&
		(categorySlug === LEARNING_SLUG || !isReadingList(row))
	);
}

/**
 * The order of a category landing, as the page states it: the most GitHub
 * stars first. Entries without a public repository or without a push in the
 * last year, and lists of links, come after. Then views, the newest and the
 * slug, so two loads of the same data give the same order.
 */
export function rankLandingRows<T extends LandingEntryRow>(
	rows: T[],
	categorySlug: string,
	now: Date
): T[] {
	const first = new Map(
		rows.map((row) => [row, isRanked(row, categorySlug, now)])
	);
	return rows.toSorted(
		(a, b) =>
			Number(first.get(b)) - Number(first.get(a)) ||
			(starsOf(b) ?? -1) - (starsOf(a) ?? -1) ||
			(b.uniqueViewCount ?? 0) - (a.uniqueViewCount ?? 0) ||
			timeOf(b.publishedAt) - timeOf(a.publishedAt) ||
			String(a.slug).localeCompare(String(b.slug))
	);
}

/** The facts of a whole category from its rows in the order of the page. */
function categoryFacts(
	ranked: LandingEntryRow[],
	categorySlug: string,
	now: Date
): CategoryFacts {
	const priced = (pricing: string) =>
		ranked.filter((row) => row.pricing === pricing).length;
	return {
		free: priced("free"),
		freemium: priced("freemium"),
		openSource: priced("open-source"),
		paid: priced("paid"),
		topStars: ranked
			.filter((row) => isRanked(row, categorySlug, now) && starsOf(row))
			.slice(0, TOP_STARS)
			.map((row) => ({
				name: row.name as string,
				slug: row.slug as string,
				stars: starsOf(row) as number,
			})),
		updatedAt: factsDate(ranked),
		updatedLastMonth: ranked.filter((row) => pushedWithin(row, MONTH_DAYS, now))
			.length,
		withStars: ranked.filter((row) => starsOf(row) !== null).length,
	};
}

/**
 * The category landing of one kind from the published rows of that
 * category, the brands those rows point at and the number of published
 * entries of the kind.
 */
export function buildCategoryLanding(input: {
	brands: LandingBrandRow[];
	category: LandingCategory;
	kind: LandingKind;
	kindTotal: number;
	now?: Date;
	rows: LandingEntryRow[];
}): CategoryLanding {
	const now = input.now ?? new Date();
	const rows = input.rows.filter(
		(row) =>
			typeof row.slug === "string" &&
			typeof row.name === "string" &&
			(row.categories ?? []).includes(input.category.name)
	);
	const publisherOf = publisherLookup(input.brands);
	const makerOf = makerLookup(input.brands);

	const publisherCounts = new Map<string, LandingCount>();
	const relatedCounts = new Map<string, LandingCount>();
	for (const row of rows) {
		const publisher = publisherOf(row);
		if (publisher) {
			const current = publisherCounts.get(publisher.slug) ?? {
				...publisher,
				count: 0,
			};
			current.count += 1;
			publisherCounts.set(publisher.slug, current);
		}
		for (const name of new Set(row.categories ?? [])) {
			const other = categoryFromName(name);
			if (!other || other.name === input.category.name) {
				continue;
			}
			const current = relatedCounts.get(other.slug) ?? { ...other, count: 0 };
			current.count += 1;
			relatedCounts.set(other.slug, current);
		}
	}

	const newest = rows
		.filter((row) => timeOf(row.publishedAt) > 0)
		.sort(
			(a, b) =>
				timeOf(b.publishedAt) - timeOf(a.publishedAt) ||
				String(a.slug).localeCompare(String(b.slug))
		)
		.slice(0, CATEGORY_LANDING_NEWEST)
		.map((row) => ({
			name: row.name as string,
			slug: row.slug as string,
			publishedAt: isoOf(row.publishedAt) as string,
		}));

	const ranked = rankLandingRows(rows, input.category.slug, now);
	const items = ranked
		.slice(0, CATEGORY_LANDING_LIMIT)
		.map((row) => toLandingEntry(row, publisherOf(row), makerOf(row)));

	return {
		kind: input.kind,
		category: input.category,
		count: rows.length,
		facts: categoryFacts(ranked, input.category.slug, now),
		kindTotal: input.kindTotal,
		indexable: isCategoryLandingIndexable(rows.length, input.kindTotal),
		items,
		newest,
		publishers: [...publisherCounts.values()]
			.sort(compareCounts)
			.slice(0, CATEGORY_LANDING_TOP),
		related: [...relatedCounts.values()]
			.sort(compareCounts)
			.slice(0, CATEGORY_LANDING_RELATED),
	};
}
