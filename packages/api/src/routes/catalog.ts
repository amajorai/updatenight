/**
 * GET /api/catalog/offline-index
 *
 * A compact copy of the published catalog for the web app's offline search:
 * a few public fields per entry and the last 500 published news items. It
 * reads nothing about the caller, so the answer is the same for everybody and
 * may be cached. The size is limited by a number of entries and by bytes.
 */
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

export const OFFLINE_INDEX_VERSION = 1;
export const OFFLINE_INDEX_MAX_ENTRIES = 5000;
export const OFFLINE_INDEX_MAX_NEWS = 500;
/** Hard limit of the answer, counted in characters of JSON. */
export const OFFLINE_INDEX_MAX_CHARS = 2_000_000;
export const OFFLINE_INDEX_CACHE_CONTROL =
	"public, max-age=3600, stale-while-revalidate=86400";

const MAX_NAME = 120;
const MAX_TAGLINE = 200;
const MAX_LABEL = 60;
const MAX_CATEGORIES = 6;
const MAX_TAGS = 10;
const MAX_URL = 500;
const KINDS = ["tool", "skill", "mcp", "component-library", "component"];
const ENTRY_FIELDS =
	"kind slug name tagline categories tags pricing componentLibrarySlug componentSlug";
const NEWS_FIELDS = "title sourceUrl sourceName postedAt";

export interface OfflineIndexEntry {
	categories: string[];
	/** Set for a component: the slug of the component inside its library. */
	componentSlug?: string;
	id: string;
	kind: string;
	/** Set for a component: the slug of its library. */
	librarySlug?: string;
	name: string;
	pricing: string;
	slug: string;
	tagline: string;
	tags: string[];
}

export interface OfflineIndexNews {
	/** ISO date of the post. */
	date: string;
	id: string;
	source: string;
	title: string;
	url: string;
}

export interface OfflineIndex {
	entries: OfflineIndexEntry[];
	/** ISO date and time when this answer was made. */
	generatedAt: string;
	news: OfflineIndexNews[];
	/** True when a limit cut the lists short. */
	truncated: boolean;
	version: number;
}

type Doc = Record<string, unknown>;

function text(value: unknown, max: number): string {
	return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function labels(value: unknown, max: number): string[] {
	if (!Array.isArray(value)) {
		return [];
	}
	const out: string[] = [];
	for (const item of value) {
		const label = text(item, MAX_LABEL);
		if (label && !out.includes(label)) {
			out.push(label);
		}
		if (out.length >= max) {
			break;
		}
	}
	return out;
}

function idOf(value: unknown): string {
	if (typeof value === "string") {
		return value.slice(0, MAX_LABEL);
	}
	if (value && typeof value === "object") {
		return String(value).slice(0, MAX_LABEL);
	}
	return "";
}

/** The public fields of one entry, or null when it can not be shown. */
export function compactEntry(doc: Doc): OfflineIndexEntry | null {
	const kind = text(doc.kind, MAX_LABEL);
	const slug = text(doc.slug, MAX_NAME);
	const name = text(doc.name, MAX_NAME);
	const id = idOf(doc._id);
	if (!(id && slug && name && KINDS.includes(kind))) {
		return null;
	}
	const entry: OfflineIndexEntry = {
		categories: labels(doc.categories, MAX_CATEGORIES),
		id,
		kind,
		name,
		pricing: text(doc.pricing, MAX_LABEL) || "unknown",
		slug,
		tagline: text(doc.tagline, MAX_TAGLINE),
		tags: labels(doc.tags, MAX_TAGS),
	};
	if (kind === "component") {
		const librarySlug = text(doc.componentLibrarySlug, MAX_NAME);
		const componentSlug = text(doc.componentSlug, MAX_NAME);
		if (!(librarySlug && componentSlug)) {
			return null;
		}
		entry.librarySlug = librarySlug;
		entry.componentSlug = componentSlug;
	}
	return entry;
}

function isoDate(value: unknown): string {
	const date =
		value instanceof Date
			? value
			: new Date(typeof value === "string" ? value : Number.NaN);
	return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

/** The public fields of one news item, or null when it can not be shown. */
export function compactNews(doc: Doc): OfflineIndexNews | null {
	const id = idOf(doc._id);
	const title = text(doc.title, MAX_TAGLINE);
	const url = text(doc.sourceUrl, MAX_URL);
	if (
		!(id && title && (url.startsWith("https://") || url.startsWith("http://")))
	) {
		return null;
	}
	return {
		date: isoDate(doc.postedAt),
		id,
		source: text(doc.sourceName, MAX_LABEL),
		title,
		url,
	};
}

/**
 * Builds the answer from database documents. Only the fields named above are
 * copied, so a field added to a model later never leaks into this answer.
 */
export function buildOfflineIndex(
	entryDocs: readonly Doc[],
	newsDocs: readonly Doc[],
	now: number,
	maxChars = OFFLINE_INDEX_MAX_CHARS
): OfflineIndex {
	const index: OfflineIndex = {
		entries: [],
		generatedAt: new Date(now).toISOString(),
		news: [],
		truncated: false,
		version: OFFLINE_INDEX_VERSION,
	};
	let chars = 200;
	const fits = (item: unknown): boolean => {
		chars += JSON.stringify(item).length + 1;
		return chars <= maxChars;
	};
	// The news goes first: it is a small, fixed number of items. After the
	// entries it would find no room once they fill the answer.
	for (const doc of newsDocs) {
		const item = compactNews(doc);
		if (!item) {
			continue;
		}
		if (index.news.length >= OFFLINE_INDEX_MAX_NEWS || !fits(item)) {
			index.truncated = true;
			break;
		}
		index.news.push(item);
	}
	for (const doc of entryDocs) {
		const entry = compactEntry(doc);
		if (!entry) {
			continue;
		}
		if (index.entries.length >= OFFLINE_INDEX_MAX_ENTRIES || !fits(entry)) {
			index.truncated = true;
			break;
		}
		index.entries.push(entry);
	}
	return index;
}

const catalog = new Hono<AppEnv>();

catalog.get("/offline-index", async (c) => {
	const { Entry, News } = await import("@updatenight/db");
	const [entryDocs, newsDocs] = await Promise.all([
		Entry.find({ status: "published" })
			.select(ENTRY_FIELDS)
			.sort({ publishedAt: -1 })
			.limit(OFFLINE_INDEX_MAX_ENTRIES + 1)
			.lean(),
		News.find({ status: "published" })
			.select(NEWS_FIELDS)
			.sort({ postedAt: -1 })
			.limit(OFFLINE_INDEX_MAX_NEWS)
			.lean(),
	]);
	c.header("Cache-Control", OFFLINE_INDEX_CACHE_CONTROL);
	return c.json(
		buildOfflineIndex(entryDocs as Doc[], newsDocs as Doc[], Date.now())
	);
});

export { catalog };
