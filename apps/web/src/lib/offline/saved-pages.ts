import {
	HEADER_CACHED_AT,
	HEADER_TITLE,
	OFFLINE_PATH,
	PAGES_CACHE,
} from "./config";

/** A document the worker keeps in un-pages. */
export interface SavedPage {
	cachedAt: number;
	/** Path and query, as shown to the visitor. */
	path: string;
	title: string;
	url: string;
}

export interface StoredPageEntry {
	cachedAt: number;
	/** The title as the worker stored it (URI encoded). */
	title: string;
	url: string;
}

export const SAVED_PAGES_LIMIT = 30;

const TITLE_SUFFIX = " | Update Night";

function decodeTitle(value: string): string {
	try {
		return decodeURIComponent(value).trim();
	} catch {
		return "";
	}
}

function toSavedPage(entry: StoredPageEntry, origin: string): SavedPage | null {
	let url: URL;
	try {
		url = new URL(entry.url);
	} catch {
		return null;
	}
	// RSC payloads and the offline page itself are not pages to list.
	if (
		url.origin !== origin ||
		url.searchParams.has("_rsc") ||
		url.pathname === OFFLINE_PATH
	) {
		return null;
	}
	const path = `${url.pathname}${url.search}`;
	const title = decodeTitle(entry.title);
	return {
		cachedAt: entry.cachedAt,
		path,
		title: title.endsWith(TITLE_SUFFIX)
			? title.slice(0, -TITLE_SUFFIX.length)
			: title || path,
		url: url.href,
	};
}

/** The documents to list on the offline page: newest first, at most 30. */
export function toSavedPages(
	entries: readonly StoredPageEntry[],
	origin: string,
	limit = SAVED_PAGES_LIMIT
): SavedPage[] {
	const pages: SavedPage[] = [];
	for (const entry of entries) {
		const page = toSavedPage(entry, origin);
		if (page) {
			pages.push(page);
		}
	}
	pages.sort((a, b) => b.cachedAt - a.cachedAt);
	return pages.slice(0, limit);
}

/** Reads the keys of un-pages in the page. Resolves to [] without a cache. */
export async function listSavedPages(): Promise<SavedPage[]> {
	if (typeof caches === "undefined" || !(await caches.has(PAGES_CACHE))) {
		return [];
	}
	const cache = await caches.open(PAGES_CACHE);
	const requests = await cache.keys();
	const entries = await Promise.all(
		requests.map(async (request) => {
			const stored = await cache.match(request);
			return {
				url: request.url,
				title: stored?.headers.get(HEADER_TITLE) ?? "",
				cachedAt: Number(stored?.headers.get(HEADER_CACHED_AT)) || 0,
			};
		})
	);
	return toSavedPages(entries, window.location.origin);
}
