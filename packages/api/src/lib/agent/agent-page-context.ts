import {
	componentsContent,
	directoryContent,
	feedContent,
	newsListContent,
	searchContent,
} from "./agent-page-lists.ts";
import { type PageTarget, pageTarget } from "./agent-page-path.ts";
import {
	entryContent,
	eventContent,
	newsContent,
	type PageReader,
	type PageRow,
	postContent,
	profileContent,
	projectContent,
	publisherContent,
	stackContent,
} from "./agent-page-records.ts";
import { findSavedTools } from "./agent-read-tools.ts";

/**
 * What the page a member asks from says, loaded here from its address and
 * never taken from the browser. Every read carries the rule of the page's
 * own route: published entries and news, listed posts, public profiles, and
 * the reader's own work. A page the reader may not open, or that shows no
 * record, gives its address only.
 */

/** The most page text the model gets, as JSON. */
export const MAX_PAGE_JSON = 6000;
const TRIMMED_TEXT_MAX = 300;

export interface PageContext {
	/** What the page shows, or null when there is nothing to read. */
	content: Record<string, unknown> | null;
	/** What kind of page it is, for example "entry" or "feed". */
	page: string;
	path: string;
}

function contentOf(
	reader: PageReader,
	target: PageTarget
): Promise<PageRow | null> | PageRow | null {
	switch (target.kind) {
		case "entry":
			return entryContent(reader, {
				kind: target.entryKind,
				slug: target.slug,
			});
		case "component":
			return entryContent(reader, {
				componentLibrarySlug: target.library,
				componentSlug: target.slug,
				kind: "component",
			});
		case "news":
			return newsContent(reader, target.id);
		case "post":
			return postContent(reader, target.id);
		case "profile":
			return profileContent(reader, target.handle);
		case "project":
			return projectContent(reader, target.id);
		case "event":
			return eventContent(target.id);
		case "stack":
			return stackContent(reader, target.id);
		case "publisher":
			return publisherContent(target.slug);
		case "directory":
			return directoryContent(target);
		case "components":
			return componentsContent(target);
		case "newsList":
			return newsListContent(target);
		case "feed":
			return feedContent(reader);
		case "search":
			return searchContent(reader, target);
		case "saved":
			return findSavedTools(reader.id, {}).then((items) => ({ items }));
		case "admin":
			return { section: target.section };
		default:
			return null;
	}
}

/** The longest list of a page, the first thing to give way. */
function longestList(content: PageRow): unknown[] | null {
	let longest: unknown[] | null = null;
	for (const value of Object.values(content)) {
		if (Array.isArray(value) && value.length > (longest?.length ?? 0)) {
			longest = value;
		}
	}
	return longest;
}

/** The page within the size limit: the ends of lists go first, then text. */
export function trimPage(content: PageRow, max = MAX_PAGE_JSON): PageRow {
	const trimmed = structuredClone(content);
	const tooLong = () => JSON.stringify(trimmed).length > max;
	while (tooLong()) {
		const list = longestList(trimmed);
		if (!list) {
			break;
		}
		list.pop();
	}
	if (tooLong()) {
		for (const [key, value] of Object.entries(trimmed)) {
			if (typeof value === "string") {
				trimmed[key] = value.slice(0, TRIMMED_TEXT_MAX);
			}
		}
	}
	return tooLong() ? {} : trimmed;
}

/**
 * The page at `path` as this reader may see it. Null for an admin page when
 * the reader is no admin.
 */
export async function loadPageContext(
	reader: PageReader,
	path: string
): Promise<PageContext | null> {
	const target = pageTarget(path);
	if (target.kind === "admin" && reader.role !== "admin") {
		return null;
	}
	const content = await contentOf(reader, target);
	return {
		content: content ? trimPage(content) : null,
		page: target.kind,
		path,
	};
}
