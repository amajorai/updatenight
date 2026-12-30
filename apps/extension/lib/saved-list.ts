// The list "Saved", as the website shows it: pages saved with the extension,
// and tools saved with a bookmark in the directory. The API keeps them apart.

import { toEntries } from "./newtab-feed";
import { domainOf, saveTypeLabel, typeFromEntryKind } from "./page-meta";
import { type LibraryItem, listBookmarks, listLibraryItems } from "./self-library";

/** One line of the list. */
export interface SavedRow {
	cover: string | null;
	createdAt: string;
	href: string;
	id: string;
	logo: string | null;
	meta: string;
	title: string;
}

function pageRow(item: LibraryItem): SavedRow {
	const site = item.siteName || domainOf(item.url);
	return {
		id: item._id,
		href: item.url,
		title: item.title || item.url,
		meta: `${saveTypeLabel(item.type)} · ${site}${item.folder ? ` · ${item.folder.name}` : ""}`,
		cover: item.cover,
		logo: item.favicon,
		createdAt: item.createdAt,
	};
}

/** A saved tool, or null when it has no page on Update Night any more. */
function bookmarkRow(save: Record<string, unknown>): SavedRow | null {
	const [entry] = toEntries([save.entryId], 1);
	if (!entry) return null;
	const kind = saveTypeLabel(typeFromEntryKind(entry.kind) ?? "tool");
	return {
		id: `entry-${entry.id}`,
		href: entry.url,
		title: entry.name,
		meta: entry.tagline ? `${kind} · ${entry.tagline}` : kind,
		cover: entry.image,
		logo: entry.logo,
		createdAt: typeof save.createdAt === "string" ? save.createdAt : "",
	};
}

const time = (row: SavedRow) => new Date(row.createdAt).getTime() || 0;

/** Both kinds of saves in one list, newest first. A tool that is in both shows once. */
export function mergeSaves(items: LibraryItem[], bookmarks: Record<string, unknown>[], q: string, limit: number): SavedRow[] {
	const listed = new Set(items.map((item) => item.entryId).filter(Boolean));
	const words = q.trim().toLowerCase();
	const tools = bookmarks
		.map(bookmarkRow)
		.filter((row): row is SavedRow => row !== null && !listed.has(row.id.slice("entry-".length)))
		.filter((row) => !words || `${row.title} ${row.meta}`.toLowerCase().includes(words));
	return [...items.map(pageRow), ...tools].sort((a, b) => time(b) - time(a)).slice(0, limit);
}

/** The newest saves, or the ones that match `q`. */
export async function listSaves(q = "", limit = 20): Promise<SavedRow[]> {
	const [items, bookmarks] = await Promise.all([listLibraryItems(q, limit), listBookmarks()]);
	return mergeSaves(items, bookmarks, q, limit);
}
