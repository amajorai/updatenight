import { z } from "zod";

/**
 * The page a member asked the chat from: what the web app may send about it
 * (its address, its title for the chip, and a quote they picked), and which
 * record or list an address stands for. The page's content never comes from
 * the browser; agent-page-context.ts loads it. No database here.
 */

export const PAGE_CONTEXT_PART = "data-page-context";
export const MAX_PAGE_PATH = 500;
export const MAX_PAGE_TITLE = 160;
/** The most text one quote carries. */
export const MAX_PAGE_QUOTE = 1500;

/** A path on this site: one leading slash, printable, no spaces or quotes. */
const SITE_PATH = /^\/(?![/\\])[^\s<>"'`\\]*$/;

export const pageContextDataSchema = z
	.strictObject({
		path: z.string().max(MAX_PAGE_PATH).regex(SITE_PATH, "Not a site path"),
		quote: z.string().trim().min(1).max(MAX_PAGE_QUOTE).optional(),
		/** False when the member took the page off and sent the quote alone. */
		shared: z.boolean().optional(),
		title: z.string().trim().min(1).max(MAX_PAGE_TITLE),
	})
	.refine(
		(data) => data.shared !== false || data.quote !== undefined,
		"Nothing to share"
	);
export type PageContextData = z.infer<typeof pageContextDataSchema>;

/** An agent is a tool with a page of its own as well, under the same slug. */
const ENTRY_SECTIONS = {
	agents: "tool",
	mcp: "mcp",
	skills: "skill",
	tools: "tool",
} as const;

const DIRECTORY_KINDS = {
	components: "component-library",
	mcp: "mcp",
	skills: "skill",
	tools: "tool",
} as const;
export type PageEntryKind =
	| (typeof ENTRY_SECTIONS)[keyof typeof ENTRY_SECTIONS]
	| "component-library";

/** What an address of the web app shows. */
export type PageTarget =
	| { kind: "admin"; section: string }
	| { entryKind: PageEntryKind; kind: "entry"; slug: string }
	| { kind: "component"; library: string; slug: string }
	| { id: string; kind: "event" | "news" | "post" | "project" }
	| { handle: string; kind: "profile" }
	| { kind: "publisher"; slug: string }
	| { id: string; kind: "stack" }
	| {
			category?: string;
			entryKind?: PageEntryKind;
			kind: "directory";
			page: number;
			query?: string;
			sort: "best" | "newest" | "stars" | "updated";
	  }
	| {
			/** Every single component of every library in one list. */
			kind: "components";
			page: number;
			query?: string;
			sort: "best" | "mix" | "newest" | "updated";
	  }
	| { category?: string; kind: "newsList"; origin?: "curated"; page: number }
	| { kind: "feed" }
	| { entryKind?: PageEntryKind; kind: "search"; query: string }
	| { kind: "saved" }
	| { kind: "other" };

const OBJECT_ID = /^[a-f\d]{24}$/i;
const SLUG = /^[a-z0-9][a-z0-9._-]{0,119}$/i;
const MAX_QUERY = 200;
const MAX_PAGE = 1000;

function recordTarget(section: string, id: string): PageTarget | null {
	switch (section) {
		case "news":
			return OBJECT_ID.test(id) ? { id, kind: "news" } : null;
		case "posts":
			return OBJECT_ID.test(id) ? { id, kind: "post" } : null;
		case "projects":
			return OBJECT_ID.test(id) ? { id, kind: "project" } : null;
		case "events":
			return OBJECT_ID.test(id) ? { id, kind: "event" } : null;
		case "people":
			return SLUG.test(id)
				? { handle: id.toLowerCase(), kind: "profile" }
				: null;
		case "publishers":
			return SLUG.test(id) ? { kind: "publisher", slug: id } : null;
		case "stacks":
			return id === "yours" ? null : { id, kind: "stack" };
		case "libraries":
			return SLUG.test(id)
				? { entryKind: "component-library", kind: "entry", slug: id }
				: null;
		default:
			return Object.hasOwn(ENTRY_SECTIONS, section) && SLUG.test(id)
				? {
						entryKind: ENTRY_SECTIONS[section as keyof typeof ENTRY_SECTIONS],
						kind: "entry",
						slug: id,
					}
				: null;
	}
}

function pageNumber(value: string | null): number {
	const page = Number.parseInt(value ?? "1", 10);
	return Number.isFinite(page) ? Math.min(Math.max(page, 1), MAX_PAGE) : 1;
}

function words(value: string | null): string | undefined {
	return value?.trim().slice(0, MAX_QUERY) || undefined;
}

function directoryKind(value: string | null): PageEntryKind | undefined {
	return value && Object.hasOwn(DIRECTORY_KINDS, value)
		? DIRECTORY_KINDS[value as keyof typeof DIRECTORY_KINDS]
		: undefined;
}

function searchKind(value: string | null): PageEntryKind | undefined {
	return Object.values(DIRECTORY_KINDS).find((kind) => kind === value);
}

/** The order a list page shows: the one named, or the one it opens in. */
function pageSort<T extends string>(
	query: URLSearchParams,
	offered: readonly T[],
	opensIn: T
): T | "best" {
	const named = query.get("sort");
	return (
		offered.find((sort) => sort === named) ??
		(words(query.get("q")) ? "best" : opensIn)
	);
}

function listTarget(section: string, query: URLSearchParams): PageTarget {
	switch (section) {
		case "":
			return { kind: "feed" };
		case "directory": {
			// Which tools are agents is a list of the web app, not in the catalog.
			if (query.get("type") === "agents") {
				return { kind: "other" };
			}
			if (query.get("type") === "components" && query.get("view") === "all") {
				return {
					kind: "components",
					page: pageNumber(query.get("page")),
					query: words(query.get("q")),
					sort: pageSort(query, ["mix", "newest", "updated"], "mix"),
				};
			}
			return {
				category: words(query.get("category")),
				entryKind: directoryKind(query.get("type")),
				kind: "directory",
				page: pageNumber(query.get("page")),
				query: words(query.get("q")),
				sort: pageSort(query, ["newest", "stars", "updated"], "newest"),
			};
		}
		case "news":
			return {
				category: words(query.get("category")),
				kind: "newsList",
				origin: query.get("origin") === "curated" ? "curated" : undefined,
				page: pageNumber(query.get("page")),
			};
		case "search":
			return {
				entryKind: searchKind(query.get("kind")),
				kind: "search",
				query: words(query.get("q")) ?? "",
			};
		case "library":
			return { kind: "saved" };
		default:
			return { kind: "other" };
	}
}

/** The record or list the page at `path` shows; "other" when it is neither. */
export function pageTarget(path: string): PageTarget {
	let segments: string[];
	let query: URLSearchParams;
	try {
		const url = new URL(path, "https://page.invalid");
		if (url.host !== "page.invalid") {
			return { kind: "other" };
		}
		segments = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
		query = url.searchParams;
	} catch {
		return { kind: "other" };
	}
	const [section = "", id, child] = segments;
	if (section === "admin") {
		return { kind: "admin", section: id ?? "overview" };
	}
	if (id === undefined) {
		return listTarget(section, query);
	}
	if (id === "category" && child && Object.hasOwn(ENTRY_SECTIONS, section)) {
		return {
			category: words(child),
			entryKind: ENTRY_SECTIONS[section as keyof typeof ENTRY_SECTIONS],
			kind: "directory",
			page: 1,
			sort: "newest",
		};
	}
	if (section === "libraries" && child) {
		return SLUG.test(id) && SLUG.test(child)
			? { kind: "component", library: id, slug: child }
			: { kind: "other" };
	}
	return recordTarget(section, id) ?? { kind: "other" };
}
