import {
	alternativesPath,
	categoryFromName,
	categoryLandingPath,
	isAlternativesIndexable,
	isCategoryLandingIndexable,
	isLandingKind,
	LANDING_LIST_PATHS,
	type LandingCategory,
	type LandingKind,
	selectAlternatives,
} from "@updatenight/types/landings";
import type { Metadata } from "next";
import { breadcrumbJsonLd } from "@/src/lib/json-ld";
import { categoryHref } from "@/src/lib/kind-path";
import { buildMetadata } from "./metadata";
import { itemListJsonLd } from "./structured-data";

/**
 * Programmatic landing pages: category landings (/tools/category/<slug>) and
 * "alternatives to X" (/tools/<slug>/alternatives), for tools, skills and MCP
 * servers. Everything here is pure: the loaders are in landings-data.ts.
 * Every reader takes an API answer of unknown shape (an older API may lack
 * fields or the route) and gives "no data" instead of failing.
 */

export const LANDING_LABELS: Record<
	LandingKind,
	{ list: string; plural: string; singular: string }
> = {
	tool: { list: "Tools", plural: "tools", singular: "tool" },
	skill: {
		list: "Agent skills",
		plural: "agent skills",
		singular: "agent skill",
	},
	mcp: { list: "MCP servers", plural: "MCP servers", singular: "MCP server" },
};

export interface LandingPublisher {
	name: string;
	slug: string;
}

export interface LandingEntry {
	categories: string[];
	hasRepo: boolean;
	name: string;
	openSource: boolean;
	pricing: string;
	publishedAt: string | null;
	publisher: LandingPublisher | null;
	slug: string;
	tagline: string;
}

export interface LandingCount extends LandingPublisher {
	count: number;
}

export interface CategoryLandingData {
	category: LandingCategory;
	count: number;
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
}

export interface EntryNewsItem {
	postedAt: string | null;
	sourceName: string;
	sourceUrl: string;
	title: string;
}

const HTTP_URL = /^https?:\/\//;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
	return typeof value === "string" ? value.trim() : "";
}

function strings(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

function count(value: unknown): number | null {
	return typeof value === "number" && Number.isInteger(value) && value >= 0
		? value
		: null;
}

function isoDate(value: unknown): string | null {
	if (typeof value !== "string" && !(value instanceof Date)) {
		return null;
	}
	const time = new Date(value).getTime();
	return Number.isNaN(time) ? null : new Date(time).toISOString();
}

function publisherOf(value: unknown): LandingPublisher | null {
	if (!isRecord(value)) {
		return null;
	}
	const name = text(value.name);
	const slug = text(value.slug);
	return name && slug ? { name, slug } : null;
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
	return {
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

function readEntries(value: unknown): LandingEntry[] {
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
		categories: strings(rawTarget.categories),
		tags: strings(rawTarget.tags),
	};
	const rows = rawRows.map((row) => ({
		row,
		kind: text(row.kind) || kind,
		slug: text(row.slug),
		status: text(row.status) || null,
		categories: strings(row.categories),
		tags: strings(row.tags),
		publishedAt: isoDate(row.publishedAt),
	}));
	const all = selectAlternatives(target, rows, Number.POSITIVE_INFINITY);
	return {
		kind,
		entry,
		count: all.length,
		indexable: isAlternativesIndexable(all.length),
		items: readEntries(all.slice(0, limit).map((item) => item.row)),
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
		return [
			{
				title,
				sourceUrl,
				sourceName: text(item.sourceName),
				postedAt: isoDate(item.postedAt),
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

/** "a", "a and b", "a, b and c". */
export function joinNames(names: readonly string[]): string {
	if (names.length <= 1) {
		return names[0] ?? "";
	}
	return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function countOf(n: number, kind: LandingKind): string {
	const label = LANDING_LABELS[kind];
	return `${n} published ${n === 1 ? label.singular : label.plural}`;
}

/**
 * The intro of a category landing, only from the data: the count, the
 * publishers with the most entries (with their real counts) and the newest
 * additions. No ranking claims, no adjectives.
 */
export function buildCategoryIntro(data: CategoryLandingData): string {
	const sentences = [
		data.count === 0
			? `Update Night lists no published ${LANDING_LABELS[data.kind].plural} in ${data.category.name} yet.`
			: `Update Night lists ${countOf(data.count, data.kind)} in ${data.category.name}.`,
	];
	const publishers = data.publishers.slice(0, 3);
	if (publishers.length > 0) {
		sentences.push(
			`${publishers.length === 1 ? "The publisher" : "Publishers"} with the most of them: ${joinNames(
				publishers.map((item) => `${item.name} (${item.count})`)
			)}.`
		);
	}
	if (data.newest.length > 0) {
		sentences.push(
			`Newest additions: ${joinNames(data.newest.map((item) => item.name))}.`
		);
	}
	return sentences.join(" ");
}

/** The intro of an alternatives page, only from the data. */
export function buildAlternativesIntro(data: AlternativesData): string {
	const label = LANDING_LABELS[data.kind];
	const categories = joinNames(data.entry.categories);
	if (data.count === 0) {
		return `No other published ${label.plural} on Update Night share a category with ${data.entry.name} yet.`;
	}
	const share = data.count === 1 ? "shares" : "share";
	const where = categories ? ` (${categories})` : "";
	return `${countOf(data.count, data.kind)} on Update Night ${share} a category with ${data.entry.name}${where}. The table compares them on what their listings state: publisher, pricing and source code.`;
}

const PRICING_LABELS: Record<string, string> = {
	free: "Free",
	freemium: "Freemium",
	paid: "Paid",
	"open-source": "Open source",
};

/** Label of a pricing tier; "Not stated" for unknown or missing tiers. */
export function pricingLabel(pricing: string): string {
	return PRICING_LABELS[pricing] ?? "Not stated";
}

/** What the listing says about the source code, nothing more. */
export function sourceLabel(
	entry: Pick<LandingEntry, "hasRepo" | "openSource">
) {
	if (entry.openSource) {
		return "Open source";
	}
	return entry.hasRepo ? "Public repository" : "Not listed";
}

/**
 * Link of a category chip on an entry page: the category landing for a
 * taxonomy category of a landing kind, otherwise the filtered list.
 */
export function categoryChipHref(kind: string, name: string): string {
	const category = categoryFromName(name);
	if (category && isLandingKind(kind)) {
		return categoryLandingPath(kind, category.slug);
	}
	return categoryHref(kind, name);
}

/** Site path of an entry page of a landing kind. */
export function landingEntryPath(kind: LandingKind, slug: string): string {
	return `${LANDING_LIST_PATHS[kind]}/${encodeURIComponent(slug)}`;
}

export function categoryLandingTitle(data: {
	category: LandingCategory;
	kind: LandingKind;
}): string {
	return `${data.category.name} ${LANDING_LABELS[data.kind].plural}`;
}

/** Metadata of a category landing; noindex while it is thin. */
export function categoryLandingMetadata(data: CategoryLandingData): Metadata {
	return buildMetadata({
		title: categoryLandingTitle(data),
		description: buildCategoryIntro(data),
		path: categoryLandingPath(data.kind, data.category.slug),
		noindex: !data.indexable,
	});
}

/** Metadata of an alternatives page; noindex while it is thin. */
export function alternativesMetadata(data: AlternativesData): Metadata {
	return buildMetadata({
		title: `Alternatives to ${data.entry.name}`,
		description: buildAlternativesIntro(data),
		path: alternativesPath(data.kind, data.entry.slug),
		image: `/og/${data.kind}/${encodeURIComponent(data.entry.slug)}`,
		imageAlt: data.entry.name,
		noindex: !data.indexable,
	});
}

/** ItemList and BreadcrumbList of a category landing. */
export function categoryLandingJsonLd(data: CategoryLandingData) {
	const path = categoryLandingPath(data.kind, data.category.slug);
	const list = LANDING_LABELS[data.kind].list;
	return [
		itemListJsonLd({
			name: categoryLandingTitle(data),
			path,
			items: data.items.map((item) => ({
				name: item.name,
				path: landingEntryPath(data.kind, item.slug),
			})),
		}),
		breadcrumbJsonLd([
			{ name: "Home", path: "/" },
			{ name: list, path: LANDING_LIST_PATHS[data.kind] },
			{ name: data.category.name, path },
		]),
	] as const;
}

/** ItemList and BreadcrumbList of an alternatives page. */
export function alternativesJsonLd(data: AlternativesData) {
	const path = alternativesPath(data.kind, data.entry.slug);
	const list = LANDING_LABELS[data.kind].list;
	return [
		itemListJsonLd({
			name: `Alternatives to ${data.entry.name}`,
			path,
			items: data.items.map((item) => ({
				name: item.name,
				path: landingEntryPath(data.kind, item.slug),
			})),
		}),
		breadcrumbJsonLd([
			{ name: "Home", path: "/" },
			{ name: list, path: LANDING_LIST_PATHS[data.kind] },
			{
				name: data.entry.name,
				path: landingEntryPath(data.kind, data.entry.slug),
			},
			{ name: "Alternatives", path },
		]),
	] as const;
}
