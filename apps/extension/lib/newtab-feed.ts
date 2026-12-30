// The feed of the new tab page: the newest stories and tools, trimmed to what
// the page shows. The last one is kept in the extension's storage, so a new
// tab has something to read at once, also without a network.

import { getCatalogEntryUrl } from "./catalog";
import { WEB_BASE } from "./site";

export interface FeedStory {
	id: string;
	title: string;
	summary: string;
	url: string;
	source: string;
	postedAt: string;
	image: string | null;
}

export interface FeedEntry {
	id: string;
	kind: string;
	name: string;
	tagline: string;
	url: string;
	image: string | null;
	logo: string | null;
}

export interface Feed {
	/** When both parts last loaded together. */
	at: number;
	news: FeedStory[];
	tools: FeedEntry[];
}

export const NEWS_COUNT = 6;
export const TOOL_COUNT = 5;
/** A feed younger than this is not asked for again by the next new tab. */
export const FRESH_MS = 5 * 60 * 1000;
/** A tab left open with a feed this old asks again when the person comes back to it. */
export const LEFT_OPEN_MS = 30 * 60 * 1000;
/** How long the page waits for an answer before it says that it could not load. */
export const TIMEOUT_MS = 15_000;
const FEED_KEY = "un_newtab_feed";

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** The address when it is a web address, else null. */
function webUrl(value: unknown): string | null {
	try {
		const url = new URL(text(value));
		return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
	} catch {
		return null;
	}
}

function records(value: unknown): Record<string, unknown>[] {
	if (!Array.isArray(value)) return [];
	return value.filter((item) => typeof item === "object" && item !== null);
}

/** The answer, or a failure when it takes longer than `ms`: a server that hangs is one that fails. */
export function within<T>(answer: Promise<T>, ms = TIMEOUT_MS): Promise<T> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error("The answer took too long.")), ms);
		answer.then(resolve, reject).finally(() => clearTimeout(timer));
	});
}

/** Stories from the API in the order given. One without a title or an address is left out. */
function readStories(items: unknown): FeedStory[] {
	const stories: FeedStory[] = [];
	for (const item of records(items)) {
		const url = webUrl(item.sourceUrl);
		const id = text(item._id);
		const title = text(item.title);
		if (!url || !id || !title) continue;
		stories.push({
			id,
			title,
			url,
			summary: text(item.summary).slice(0, 280),
			source: text(item.sourceName) || new URL(url).hostname.replace(/^www\./, ""),
			postedAt: text(item.postedAt),
			image: webUrl(item.image),
		});
	}
	return stories;
}

/** The stories of the feed, newest first. */
export function toStories(items: unknown, limit = NEWS_COUNT): FeedStory[] {
	const time = (story: FeedStory) => new Date(story.postedAt).getTime() || 0;
	return readStories(items)
		.sort((a, b) => time(b) - time(a))
		.slice(0, limit);
}

/** The stories of a search, best match first, as the API orders them. */
export function toFoundStories(items: unknown, limit: number): FeedStory[] {
	return readStories(items).slice(0, limit);
}

/** The entry's page. A single component sits under its library, the rest under their kind. */
function entryUrl(item: Record<string, unknown>, kind: string): string | null {
	if (kind !== "component") return getCatalogEntryUrl(kind, text(item.slug));
	const library = text(item.componentLibrarySlug);
	const component = text(item.componentSlug);
	if (!library || !component) return null;
	return `${WEB_BASE}/libraries/${encodeURIComponent(library)}/${encodeURIComponent(component)}`;
}

/** Entries from the API that have a page on Update Night, in the order given. */
export function toEntries(items: unknown, limit = TOOL_COUNT): FeedEntry[] {
	const entries: FeedEntry[] = [];
	for (const item of records(items)) {
		const kind = text(item.kind);
		const url = entryUrl(item, kind);
		const id = text(item._id);
		const name = text(item.name);
		if (!url || !id || !name) continue;
		entries.push({
			id,
			kind,
			name,
			url,
			tagline: text(item.tagline),
			image: webUrl(item.ogImage),
			logo: webUrl(item.logo),
		});
	}
	return entries.slice(0, limit);
}

/** What storage held, or null when it is not a feed this version can show. */
export function parseFeed(stored: unknown): Feed | null {
	if (typeof stored !== "object" || stored === null) return null;
	const { at, news, tools } = stored as Partial<Feed>;
	if (typeof at !== "number" || !Array.isArray(news) || !Array.isArray(tools)) return null;
	const hasText = (item: object, keys: string[]) =>
		keys.every((key) => typeof (item as Record<string, unknown>)[key] === "string");
	return {
		at,
		news: records(news).filter((s) => hasText(s, ["id", "title", "summary", "url", "source", "postedAt"])) as unknown as FeedStory[],
		tools: records(tools).filter((t) => hasText(t, ["id", "kind", "name", "tagline", "url"])) as unknown as FeedEntry[],
	};
}

/**
 * The feed after a refresh. A part that failed (null) keeps what was there,
 * and then the feed keeps its old time too, so the next new tab asks again.
 */
export function mergeFeed(
	old: Feed | null,
	loaded: { news: FeedStory[] | null; tools: FeedEntry[] | null },
	now: number
): Feed {
	return {
		at: loaded.news && loaded.tools ? now : (old?.at ?? 0),
		news: loaded.news ?? old?.news ?? [],
		tools: loaded.tools ?? old?.tools ?? [],
	};
}

export function isFresh(feed: Feed | null, now: number): boolean {
	// A clock set back would leave a time in the future: that is not fresh.
	return feed !== null && feed.at <= now && now - feed.at < FRESH_MS;
}

/** Is this the feed of a tab that was left open? Then it is asked for again. */
export function isLeftOpen(feed: Feed | null, now: number): boolean {
	return feed === null || feed.at > now || now - feed.at >= LEFT_OPEN_MS;
}

/** What a screen reader hears after a search. Null: that half failed. */
export function foundSummary(entries: number | null, stories: number | null): string {
	const directory = entries === null ? "The directory could not load" : `Found ${entries} in the directory`;
	const news = stories === null ? "The news could not load" : `Found ${stories} in the news`;
	return `${directory}. ${news}.`;
}

export async function readFeed(): Promise<Feed | null> {
	const result = await browser.storage.local.get(FEED_KEY);
	return parseFeed(result[FEED_KEY]);
}

export async function writeFeed(feed: Feed): Promise<void> {
	await browser.storage.local.set({ [FEED_KEY]: feed });
}
