/**
 * Types and readers of the landing pages: every reader takes an API answer of
 * unknown shape and gives "no data" instead of failing. Re-exported from
 * landings.ts; import from there.
 */

import type { NewsOutlet } from "@updatenight/types";
import {
	categoryFromName,
	isAlternativesIndexable,
	isCategoryLandingIndexable,
	type LandingCategory,
	type LandingKind,
	selectAlternatives,
	selectSimilar,
} from "@updatenight/types/landings";
import { entryOwnLogo } from "../catalog-entry";
import { isRecord } from "../is-record";

export interface LandingPublisher {
	name: string;
	slug: string;
}

/**
 * What a directory card needs of an entry on top of its landing fields: the
 * fields of a catalog list item. Only an entry with an id has it, since a
 * card saves and shares by that id.
 */
export interface LandingCard {
	_id: string;
	brand: {
		logo?: string;
		name: string;
		slug: string;
		verified?: boolean;
	} | null;
	featured: boolean;
	/** The entry's own logo, drawn when its maker has none. */
	logo?: string;
	ogImage?: string;
	/** When its GitHub repository was last pushed to (ISO date). */
	pushedAt?: string;
	repoUrl?: string;
	sponsored: boolean;
	stars?: number;
}

export interface LandingEntry {
	/** The fields of its directory card, when the API answers them. */
	card?: LandingCard;
	categories: string[];
	hasRepo: boolean;
	name: string;
	openSource: boolean;
	pricing: string;
	publishedAt: string | null;
	publisher: LandingPublisher | null;
	/** On an alternatives page: the tags it shares with the entry. */
	shared?: string[];
	slug: string;
	tagline: string;
}

export interface LandingCount extends LandingPublisher {
	count: number;
}

/** Counts of a whole category, which its words are written from. */
export interface CategoryFacts {
	free: number;
	freemium: number;
	openSource: number;
	paid: number;
	topStars: { name: string; slug: string; stars: number }[];
	updatedAt: string | null;
	updatedLastMonth: number;
	withStars: number;
}

export interface CategoryLandingData {
	category: LandingCategory;
	count: number;
	/** Null when the API is older than the facts. */
	facts: CategoryFacts | null;
	indexable: boolean;
	items: LandingEntry[];
	kind: LandingKind;
	kindTotal: number | null;
	newest: { name: string; slug: string }[];
	publishers: LandingCount[];
	related: LandingCount[];
}

export interface AlternativesData {
	count: number;
	entry: LandingEntry;
	indexable: boolean;
	items: LandingEntry[];
	kind: LandingKind;
	/** Entries of the same categories, when there are too few alternatives. */
	similar: LandingEntry[];
	/** The date of the newest fact on the page. */
	updatedAt: string | null;
}

export interface EntryNewsItem {
	/** The story, for its own page here. */
	id?: string;
	/** The outlet's profile, when the story is linked to one. */
	outlet?: NewsOutlet;
	postedAt: string | null;
	sourceName: string;
	sourceUrl: string;
	title: string;
}

const HTTP_URL = /^https?:\/\//;

export function text(value: unknown): string {
	return typeof value === "string" ? value.trim() : "";
}

export function strings(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

export function count(value: unknown): number | null {
	return typeof value === "number" && Number.isInteger(value) && value >= 0
		? value
		: null;
}

export function isoDate(value: unknown): string | null {
	if (typeof value !== "string" && !(value instanceof Date)) {
		return null;
	}
	const time = new Date(value).getTime();
	return Number.isNaN(time) ? null : new Date(time).toISOString();
}

export function publisherOf(value: unknown): LandingPublisher | null {
	if (!isRecord(value)) {
		return null;
	}
	const name = text(value.name);
	const slug = text(value.slug);
	return name && slug ? { name, slug } : null;
}

/** A story's outlet; undefined without a name and a slug. */
function outletOf(value: unknown): NewsOutlet | undefined {
	const publisher = publisherOf(value);
	if (!(publisher && isRecord(value))) {
		return;
	}
	const logo = text(value.logo);
	return logo && HTTP_URL.test(logo) ? { ...publisher, logo } : publisher;
}

/** The maker of a card: a publisher with its logo and its verified mark. */
function makerOf(value: unknown): LandingCard["brand"] {
	const publisher = publisherOf(value);
	if (!(publisher && isRecord(value))) {
		return null;
	}
	const logo = text(value.logo);
	return {
		...publisher,
		...(logo && HTTP_URL.test(logo) ? { logo } : {}),
		...(value.verified === true ? { verified: true } : {}),
	};
}

/**
 * The card fields of an API row (the landing API and the catalog lists name
 * them alike), or undefined for a row without an id.
 */
function cardOf(value: Record<string, unknown>): LandingCard | undefined {
	const id = text(value._id);
	if (!id) {
		return;
	}
	const github = isRecord(value.github) ? value.github : {};
	const logo = entryOwnLogo(value);
	const ogImage = text(value.ogImage);
	const repoUrl = text(value.repoUrl);
	const pushedAt = isoDate(github.pushedAt);
	const stars = github.stars;
	return {
		_id: id,
		brand: makerOf(value.brand) ?? makerOf(value.publisher),
		featured: value.featured === true,
		sponsored: value.sponsored === true,
		...(logo ? { logo } : {}),
		...(ogImage ? { ogImage } : {}),
		...(repoUrl ? { repoUrl } : {}),
		...(pushedAt ? { pushedAt } : {}),
		...(typeof stars === "number" && Number.isFinite(stars) && stars >= 0
			? { stars }
			: {}),
	};
}

/**
 * One entry card from an API row: the landing API shape (publisher,
 * openSource, hasRepo) or a plain catalog row (brand, pricing, repoUrl).
 * Null without a slug and a name.
 */
export function readLandingEntry(value: unknown): LandingEntry | null {
	if (!isRecord(value)) {
		return null;
	}
	const slug = text(value.slug);
	const name = text(value.name);
	if (!(slug && name)) {
		return null;
	}
	const pricing = text(value.pricing) || "unknown";
	const card = cardOf(value);
	const shared = strings(value.shared);
	return {
		...(card ? { card } : {}),
		...(shared.length > 0 ? { shared } : {}),
		slug,
		name,
		tagline: text(value.tagline),
		pricing,
		openSource: value.openSource === true || pricing === "open-source",
		hasRepo: value.hasRepo === true || text(value.repoUrl).length > 0,
		categories: strings(value.categories).filter((item) =>
			Boolean(categoryFromName(item))
		),
		publishedAt: isoDate(value.publishedAt),
		publisher: publisherOf(value.publisher) ?? publisherOf(value.brand),
	};
}

export function readEntries(value: unknown): LandingEntry[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.flatMap((item) => {
		const entry = readLandingEntry(item);
		return entry ? [entry] : [];
	});
}

function readCounts(value: unknown): LandingCount[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.flatMap((item) => {
		const publisher = publisherOf(item);
		const n = isRecord(item) ? count(item.count) : null;
		return publisher && n !== null ? [{ ...publisher, count: n }] : [];
	});
}

function readFacts(value: unknown): CategoryFacts | null {
	if (!(isRecord(value) && Array.isArray(value.topStars))) {
		return null;
	}
	const counted = (key: string) => count(value[key]) ?? 0;
	return {
		free: counted("free"),
		freemium: counted("freemium"),
		openSource: counted("openSource"),
		paid: counted("paid"),
		topStars: value.topStars.flatMap((item) => {
			const named = publisherOf(item);
			const stars = isRecord(item) ? count(item.stars) : null;
			return named && stars ? [{ ...named, stars }] : [];
		}),
		updatedAt: isoDate(value.updatedAt),
		updatedLastMonth: counted("updatedLastMonth"),
		withStars: counted("withStars"),
	};
}

/** A category landing answer of /api/landings/category, or null. */
export function readCategoryLanding(
	data: unknown,
	kind: LandingKind,
	category: LandingCategory
): CategoryLandingData | null {
	if (!isRecord(data)) {
		return null;
	}
	const total = count(data.count);
	if (total === null || !Array.isArray(data.items)) {
		return null;
	}
	const kindTotal = count(data.kindTotal);
	return {
		kind,
		category,
		count: total,
		facts: readFacts(data.facts),
		kindTotal,
		// Recomputed here, so a page never claims more than the shared rule.
		indexable: isCategoryLandingIndexable(total, kindTotal),
		items: readEntries(data.items),
		newest: readEntries(data.newest).map(({ name, slug }) => ({ name, slug })),
		publishers: readCounts(data.publishers),
		related: readCounts(data.related).filter(
			(item) => item.slug !== category.slug && categoryFromName(item.name)
		),
	};
}

/**
 * A category landing from the plain catalog list (`/api/entries?category=`),
 * for an API without the landing route: no publishers and no kind total.
 */
export function categoryLandingFromList(
	data: unknown,
	kind: LandingKind,
	category: LandingCategory
): CategoryLandingData {
	const raw = isRecord(data) && Array.isArray(data.items) ? data.items : [];
	const items = readEntries(raw).filter((item) =>
		item.categories.includes(category.name)
	);
	const total = (isRecord(data) ? count(data.total) : null) ?? items.length;
	const related = new Map<string, LandingCount>();
	for (const item of items) {
		for (const name of item.categories) {
			const other = categoryFromName(name);
			if (!other || other.slug === category.slug) {
				continue;
			}
			const current = related.get(other.slug) ?? { ...other, count: 0 };
			current.count += 1;
			related.set(other.slug, current);
		}
	}
	const newest = items
		.filter((item) => item.publishedAt)
		.sort(
			(a, b) =>
				String(b.publishedAt).localeCompare(String(a.publishedAt)) ||
				a.slug.localeCompare(b.slug)
		)
		.slice(0, 3)
		.map(({ name, slug }) => ({ name, slug }));
	return {
		kind,
		category,
		count: total,
		facts: null,
		kindTotal: null,
		indexable: isCategoryLandingIndexable(total),
		items,
		newest,
		publishers: [],
		related: [...related.values()].sort(
			(a, b) => b.count - a.count || a.name.localeCompare(b.name)
		),
	};
}

/** An alternatives answer of /api/landings/alternatives, or null. */
export function readAlternatives(
	data: unknown,
	kind: LandingKind
): AlternativesData | null {
	if (!isRecord(data)) {
		return null;
	}
	const entry = readLandingEntry(data.entry);
	const total = count(data.count);
	if (!entry || total === null) {
		return null;
	}
	return {
		kind,
		entry,
		count: total,
		indexable: isAlternativesIndexable(total),
		items: readEntries(data.items).filter((item) => item.slug !== entry.slug),
		similar: readEntries(data.similar),
		updatedAt: isoDate(data.updatedAt),
	};
}

/**
 * Alternatives from an entry detail and a catalog list of its categories, for
 * an API without the landing route. Same shared rule and order.
 */
export function alternativesFromList(
	detail: unknown,
	list: unknown,
	kind: LandingKind,
	limit: number
): AlternativesData | null {
	const entry = readLandingEntry(detail);
	if (!entry) {
		return null;
	}
	const rawTarget: Record<string, unknown> = isRecord(detail) ? detail : {};
	const rawRows =
		isRecord(list) && Array.isArray(list.items)
			? list.items.filter(isRecord)
			: [];
	const target = {
		kind,
		slug: entry.slug,
		name: entry.name,
		tagline: entry.tagline,
		categories: strings(rawTarget.categories),
		tags: strings(rawTarget.tags),
	};
	const rows = rawRows.map((row) => ({
		row,
		kind: text(row.kind) || kind,
		slug: text(row.slug),
		name: text(row.name),
		tagline: text(row.tagline),
		status: text(row.status) || null,
		categories: strings(row.categories),
		tags: strings(row.tags),
		publishedAt: isoDate(row.publishedAt),
	}));
	const all = selectAlternatives(target, rows, Number.POSITIVE_INFINITY);
	const indexable = isAlternativesIndexable(all.length);
	const taken = new Set(all);
	const similar = indexable
		? []
		: selectSimilar(
				target,
				rows.filter((row) => !taken.has(row))
			);
	return {
		kind,
		entry,
		count: all.length,
		indexable,
		items: readEntries(all.slice(0, limit).map((item) => item.row)),
		similar: readEntries(similar.map((item) => item.row)),
		updatedAt: null,
	};
}

/** The news of /api/landings/entry-news that have a title and an http URL. */
export function readEntryNews(data: unknown): EntryNewsItem[] {
	if (!(isRecord(data) && Array.isArray(data.items))) {
		return [];
	}
	return data.items.flatMap((item) => {
		if (!isRecord(item)) {
			return [];
		}
		const title = text(item.title);
		const sourceUrl = text(item.sourceUrl);
		if (!(title && HTTP_URL.test(sourceUrl))) {
			return [];
		}
		const id = text(item._id);
		const outlet = outletOf(item.outlet);
		return [
			{
				...(id ? { id } : {}),
				title,
				sourceUrl,
				sourceName: text(item.sourceName),
				postedAt: isoDate(item.postedAt),
				...(outlet ? { outlet } : {}),
			},
		];
	});
}

/** Entry cards of a publisher answer (/api/brands/<slug>/entries), one kind. */
export function readPublisherEntries(
	data: unknown,
	kind: LandingKind,
	exceptSlug: string
): LandingEntry[] {
	if (!Array.isArray(data)) {
		return [];
	}
	return readEntries(
		data.filter((row) => isRecord(row) && row.kind === kind)
	).filter((item) => item.slug !== exceptSlug);
}
