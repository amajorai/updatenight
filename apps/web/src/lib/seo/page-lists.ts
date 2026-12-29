import { agentPath } from "@/src/lib/agents/registry";
import { type DirectoryTypeId, directoryHref } from "@/src/lib/directory";
import { newsItemPath } from "@/src/lib/news";
import { STATIC_PAGES } from "./pages";
import {
	catalogListJsonLd,
	itemListJsonLd,
	LIST_JSON_LD_LIMIT,
	type ListItemInput,
	type ListJsonLdKind,
	type ListNameSlug,
	listItemPath,
} from "./structured-data";

/**
 * ItemList structured data of a list page, from the very items the page
 * shows. Only the plain first page of a list gets one: page 2, a filter, a
 * search or another order shows other items than the list it names. An empty
 * list gets none.
 */

type ItemList = ReturnType<typeof itemListJsonLd>;

/** The list each directory type stands for; "all" mixes them. */
const TYPE_LISTS: Partial<Record<DirectoryTypeId, ListJsonLdKind>> = {
	tools: "tool",
	skills: "skill",
	mcp: "mcp",
	components: "library",
};

/** The list an entry's own page belongs to, by its kind. */
const KIND_LISTS: Record<string, ListJsonLdKind | undefined> = {
	tool: "tool",
	skill: "skill",
	mcp: "mcp",
	"component-library": "library",
};

function listOf(
	name: string,
	path: string,
	items: ListItemInput[]
): ItemList | null {
	return items.length > 0
		? itemListJsonLd({ name, path, items: items.slice(0, LIST_JSON_LD_LIMIT) })
		: null;
}

/** The entries of the directory, or of one type of it. */
export function directoryListJsonLd(
	type: DirectoryTypeId,
	entries: readonly (ListNameSlug & { kind: string })[]
): ItemList | null {
	const list = TYPE_LISTS[type];
	if (list) {
		return entries.length > 0 ? catalogListJsonLd(list, [...entries]) : null;
	}
	if (type === "agents") {
		return listOf(
			"Agents",
			directoryHref({ type }),
			entries.map(({ name, slug }) => ({ name, path: agentPath(slug) }))
		);
	}
	return listOf(
		"Directory",
		STATIC_PAGES.directory.path,
		entries.flatMap(({ kind, name, slug }) => {
			const own = KIND_LISTS[kind];
			return own ? [{ name, path: listItemPath(own, slug) }] : [];
		})
	);
}

/** The stories of the news page, each with its own page here. */
export function newsListJsonLd(
	stories: readonly { _id: string; title: string }[]
): ItemList | null {
	return listOf(
		"News",
		"/news",
		stories.map((story) => ({
			name: story.title,
			path: newsItemPath(story._id),
		}))
	);
}

/** The tool makers of the publishers page. */
export function publishersListJsonLd(
	publishers: readonly ListNameSlug[]
): ItemList | null {
	return listOf(
		"Publishers",
		"/publishers",
		publishers.map(({ name, slug }) => ({
			name,
			path: `/publishers/${encodeURIComponent(slug)}`,
		}))
	);
}
