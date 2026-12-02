/**
 * The compact copy of the published catalog that is kept on the device, so
 * search and browse work without a connection for entries that were never
 * opened. It comes from GET /api/catalog/offline-index, holds public fields
 * only and is the same for every visitor, so it survives sign-out.
 *
 * This file holds the pure rules (reading the answer, search scoring, which
 * view stands in for which page). The storage is in catalog-store.ts.
 */
import {
	getComponentLibraryHref,
	getComponentPageHref,
} from "@updatenight/types";

export const CATALOG_KINDS = [
	"tool",
	"skill",
	"mcp",
	"component-library",
	"component",
] as const;
export type CatalogKind = (typeof CATALOG_KINDS)[number];

const PRICING = ["free", "freemium", "paid", "open-source", "unknown"] as const;
export type CatalogPricing = (typeof PRICING)[number];

export interface CatalogEntry {
	categories: string[];
	/** Set for a component: its slug inside the library. */
	componentSlug?: string;
	id: string;
	kind: CatalogKind;
	/** Set for a component: the slug of its library. */
	librarySlug?: string;
	name: string;
	pricing: CatalogPricing;
	slug: string;
	tagline: string;
	tags: string[];
}

export interface CatalogNews {
	/** ISO date, or an empty string when it is not known. */
	date: string;
	id: string;
	source: string;
	title: string;
	url: string;
}

export interface CatalogIndex {
	entries: CatalogEntry[];
	generatedAt: string;
	news: CatalogNews[];
}

/** What is stored on the device. */
export interface CatalogCopy {
	index: CatalogIndex;
	/** Milliseconds since 1970, when this copy was stored. */
	savedAt: number;
}

export const CATALOG_INDEX_PATH = "/api/catalog/offline-index";
export const CATALOG_INDEX_VERSION = 1;
/** The copy is fetched again at most once a day. */
export const CATALOG_REFRESH_MS = 86_400_000;
/** An answer longer than this is not read. The API stops at 2 million. */
export const CATALOG_MAX_CHARS = 3_000_000;
export const CATALOG_MAX_ENTRIES = 6000;
export const CATALOG_MAX_NEWS = 500;
export const OFFLINE_RESULTS_NOTE = "Offline results from your saved copy";
export const FULL_PAGE_NEEDS_CONNECTION = "The full page needs a connection.";

const MAX_TEXT = 300;
const MAX_URL = 500;
const MAX_LABELS = 12;
const MAX_TERMS = 8;
const MAX_QUERY = 200;
const WHITESPACE = /\s+/;
const TRAILING_SLASHES = /\/+$/;
const SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]{0,119}$/i;

function text(value: unknown): string {
	return typeof value === "string" ? value.slice(0, MAX_TEXT) : "";
}

function labels(value: unknown): string[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value
		.filter((item): item is string => typeof item === "string")
		.slice(0, MAX_LABELS)
		.map((item) => item.slice(0, MAX_TEXT));
}

function isWebUrl(url: string): boolean {
	return url.startsWith("https://") || url.startsWith("http://");
}

function readEntry(value: unknown): CatalogEntry | null {
	if (!value || typeof value !== "object") {
		return null;
	}
	const raw = value as Record<string, unknown>;
	const kind = CATALOG_KINDS.find((item) => item === raw.kind);
	const id = text(raw.id);
	const slug = text(raw.slug);
	const name = text(raw.name);
	if (!(kind && id && name && SLUG_PATTERN.test(slug))) {
		return null;
	}
	const entry: CatalogEntry = {
		categories: labels(raw.categories),
		id,
		kind,
		name,
		pricing: PRICING.find((item) => item === raw.pricing) ?? "unknown",
		slug,
		tagline: text(raw.tagline),
		tags: labels(raw.tags),
	};
	if (kind === "component") {
		const librarySlug = text(raw.librarySlug);
		const componentSlug = text(raw.componentSlug);
		if (!(SLUG_PATTERN.test(librarySlug) && SLUG_PATTERN.test(componentSlug))) {
			return null;
		}
		entry.librarySlug = librarySlug;
		entry.componentSlug = componentSlug;
	}
	return entry;
}

function readNews(value: unknown): CatalogNews | null {
	if (!value || typeof value !== "object") {
		return null;
	}
	const raw = value as Record<string, unknown>;
	const id = text(raw.id);
	const title = text(raw.title);
	const url = typeof raw.url === "string" ? raw.url.slice(0, MAX_URL) : "";
	// Only web links: the URL becomes the target of a link on the page.
	if (!(id && title && isWebUrl(url))) {
		return null;
	}
	return { date: text(raw.date), id, source: text(raw.source), title, url };
}

/**
 * Reads the answer of the API. Nothing is trusted: an item that does not have
 * the expected shape is dropped, and null is returned when the whole answer
 * is not an index of the known version.
 */
export function parseCatalogIndex(value: unknown): CatalogIndex | null {
	if (!value || typeof value !== "object") {
		return null;
	}
	const raw = value as Record<string, unknown>;
	if (
		raw.version !== CATALOG_INDEX_VERSION ||
		!Array.isArray(raw.entries) ||
		!Array.isArray(raw.news)
	) {
		return null;
	}
	const entries: CatalogEntry[] = [];
	for (const item of raw.entries.slice(0, CATALOG_MAX_ENTRIES)) {
		const entry = readEntry(item);
		if (entry) {
			entries.push(entry);
		}
	}
	const news: CatalogNews[] = [];
	for (const item of raw.news.slice(0, CATALOG_MAX_NEWS)) {
		const one = readNews(item);
		if (one) {
			news.push(one);
		}
	}
	return { entries, generatedAt: text(raw.generatedAt), news };
}

/** The page of an entry in this app. */
export function catalogEntryPath(entry: CatalogEntry): string {
	if (entry.kind === "component-library") {
		return getComponentLibraryHref(entry.slug);
	}
	if (entry.kind === "component" && entry.librarySlug && entry.componentSlug) {
		return getComponentPageHref(entry.librarySlug, entry.componentSlug);
	}
	if (entry.kind === "mcp") {
		return `/mcp/${encodeURIComponent(entry.slug)}`;
	}
	return `/${entry.kind}s/${encodeURIComponent(entry.slug)}`;
}

/** The words of a query, lower case, at most eight. */
export function queryTerms(query: string): string[] {
	return query
		.toLowerCase()
		.split(WHITESPACE)
		.filter(Boolean)
		.slice(0, MAX_TERMS);
}

function scoreName(name: string, term: string): number {
	if (name === term) {
		return 100;
	}
	if (name.startsWith(term)) {
		return 60;
	}
	if (name.split(WHITESPACE).some((word) => word.startsWith(term))) {
		return 45;
	}
	return name.includes(term) ? 30 : 0;
}

function scoreLabels(entry: CatalogEntry, term: string): number {
	const marks = [...entry.tags, ...entry.categories].map((label) =>
		label.toLowerCase()
	);
	if (marks.includes(term)) {
		return 8;
	}
	return marks.some((label) => label.includes(term)) ? 4 : 0;
}

/**
 * How well one word fits one entry: the name counts most, then the tagline,
 * then tags and categories. 0 means the word is nowhere in the entry.
 */
export function scoreTerm(entry: CatalogEntry, term: string): number {
	const tagline = entry.tagline.toLowerCase().includes(term) ? 10 : 0;
	return (
		scoreName(entry.name.toLowerCase(), term) +
		tagline +
		scoreLabels(entry, term)
	);
}

/** The score of an entry for a whole query. Every word must be found. */
export function scoreEntry(
	entry: CatalogEntry,
	terms: readonly string[]
): number {
	let total = 0;
	for (const term of terms) {
		const score = scoreTerm(entry, term);
		if (score === 0) {
			return 0;
		}
		total += score;
	}
	return total;
}

/** Entries that fit the query, best first. An empty query finds nothing. */
export function searchCatalog(
	index: CatalogIndex,
	query: string,
	options: { kinds?: readonly CatalogKind[]; limit?: number } = {}
): CatalogEntry[] {
	const terms = queryTerms(query);
	if (terms.length === 0) {
		return [];
	}
	const found: { entry: CatalogEntry; score: number }[] = [];
	for (const entry of index.entries) {
		if (options.kinds && !options.kinds.includes(entry.kind)) {
			continue;
		}
		const score = scoreEntry(entry, terms);
		if (score > 0) {
			found.push({ entry, score });
		}
	}
	found.sort(
		(a, b) =>
			b.score - a.score ||
			a.entry.name.length - b.entry.name.length ||
			a.entry.name.localeCompare(b.entry.name)
	);
	return found.slice(0, options.limit ?? 60).map((item) => item.entry);
}

/** News items whose title or source holds every word of the query. */
export function searchNews(
	index: CatalogIndex,
	query: string,
	limit = 20
): CatalogNews[] {
	const terms = queryTerms(query);
	if (terms.length === 0) {
		return [];
	}
	return index.news
		.filter((item) => {
			const haystack = `${item.title} ${item.source}`.toLowerCase();
			return terms.every((term) => haystack.includes(term));
		})
		.slice(0, limit);
}

/** The entries of some kinds, in the order of the copy (newest first). */
export function listByKinds(
	index: CatalogIndex,
	kinds: readonly CatalogKind[],
	limit = 60
): CatalogEntry[] {
	return index.entries
		.filter((entry) => kinds.includes(entry.kind))
		.slice(0, limit);
}

export type CatalogView =
	| { kind: "entry"; path: string }
	| { kind: "listing"; kinds: readonly CatalogKind[]; label: string }
	| { kind: "news" }
	| { kind: "search"; query: string };

const LISTINGS: Record<
	string,
	{ kinds: readonly CatalogKind[]; label: string }
> = {
	"/tools": { kinds: ["tool"], label: "Tools" },
	"/skills": { kinds: ["skill"], label: "Skills" },
	"/mcp": { kinds: ["mcp"], label: "MCP servers" },
	"/libraries": {
		kinds: ["component-library", "component"],
		label: "Components",
	},
};

/** The old list path of each directory ?type= value. */
const DIRECTORY_LISTING_PATHS: Record<string, string> = {
	tools: "/tools",
	skills: "/skills",
	mcp: "/mcp",
	components: "/libraries",
};

function trimPath(pathname: string): string {
	let path = pathname;
	try {
		path = decodeURIComponent(pathname);
	} catch {
		// Keep the raw path: it then matches no entry.
	}
	return path.toLowerCase().replace(TRAILING_SLASHES, "") || "/";
}

/**
 * What the local copy can show in place of a page that is not saved on the
 * device: the search, a listing, the news list or one entry. Null for every
 * other page.
 */
export function catalogViewFor(
	pathname: string,
	search = ""
): CatalogView | null {
	const path = trimPath(pathname);
	if (path === "/search") {
		const query = new URLSearchParams(search).get("q") ?? "";
		return { kind: "search", query: query.trim().slice(0, MAX_QUERY) };
	}
	if (path === "/news") {
		return { kind: "news" };
	}
	// The one directory: its ?type= names the old list it stands for.
	if (path === "/directory") {
		const type = new URLSearchParams(search).get("type");
		const legacy = type ? DIRECTORY_LISTING_PATHS[type] : undefined;
		const typed = legacy ? LISTINGS[legacy] : undefined;
		return typed
			? { kind: "listing", ...typed }
			: {
					kind: "listing",
					kinds: ["tool", "skill", "mcp", "component-library"],
					label: "Directory",
				};
	}
	const listing = LISTINGS[path];
	if (listing) {
		return { kind: "listing", ...listing };
	}
	if (Object.keys(LISTINGS).some((prefix) => path.startsWith(`${prefix}/`))) {
		return { kind: "entry", path };
	}
	return null;
}

/** The entry whose page has this path, or null when the copy does not hold it. */
export function findEntryByPath(
	index: CatalogIndex,
	pathname: string
): CatalogEntry | null {
	const path = trimPath(pathname);
	return (
		index.entries.find((entry) => trimPath(catalogEntryPath(entry)) === path) ??
		null
	);
}

/**
 * True when a new copy should be fetched: there is a connection, the visitor
 * did not ask the browser to save data, and the copy on the device is missing
 * or older than a day.
 */
export function shouldRefreshCatalog(input: {
	now: number;
	online: boolean;
	saveData: boolean;
	savedAt: number | null;
}): boolean {
	if (!input.online || input.saveData) {
		return false;
	}
	if (input.savedAt === null) {
		return true;
	}
	const age = input.now - input.savedAt;
	// A time stamp from the future is not trusted.
	return age < 0 || age >= CATALOG_REFRESH_MS;
}

const KIND_LABELS: Record<CatalogKind, string> = {
	component: "Component",
	"component-library": "Component library",
	mcp: "MCP server",
	skill: "Skill",
	tool: "Tool",
};

/** Label of a kind for a result row. */
export function kindLabel(kind: CatalogKind): string {
	return KIND_LABELS[kind];
}
