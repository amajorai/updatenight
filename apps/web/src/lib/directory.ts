import type { CatalogEntryKind } from "@updatenight/types";

/**
 * The one catalog directory. Tools, agent skills, MCP servers and component
 * libraries all live on /directory, and the type filter (?type=) picks one of
 * them. Agents are the tools that lib/agents/registry.ts names, so an agent is
 * counted under Tools too. The old list pages (/tools, /skills, /mcp, /libraries) redirect here
 * with the matching type (see next.config.ts), so their links keep working.
 */
export const DIRECTORY_PATH = "/directory";

export const DIRECTORY_TYPES = [
	{ id: "all", label: "All", kind: undefined },
	{ id: "tools", label: "Tools", kind: "tool" },
	{ id: "agents", label: "Agents", kind: "tool" },
	{ id: "skills", label: "Agent skills", kind: "skill" },
	{ id: "mcp", label: "MCP servers", kind: "mcp" },
	{ id: "components", label: "Components", kind: "component-library" },
] as const satisfies readonly {
	id: string;
	kind: CatalogEntryKind | undefined;
	label: string;
}[];

export type DirectoryType = (typeof DIRECTORY_TYPES)[number];
export type DirectoryTypeId = DirectoryType["id"];

/** The old list path of each type, which now redirects to the directory. */
export const LEGACY_LIST_PATHS: Record<
	Exclude<DirectoryTypeId, "all">,
	string
> = {
	tools: "/tools",
	agents: "/agents",
	skills: "/skills",
	mcp: "/mcp",
	components: "/libraries",
};

const TYPE_OF_KIND: Record<string, Exclude<DirectoryTypeId, "all">> = {
	tool: "tools",
	skill: "skills",
	mcp: "mcp",
	"component-library": "components",
	component: "components",
};

/** The directory type of an entry kind ("tool" is "tools"). */
export function directoryTypeOfKind(
	kind: string
): Exclude<DirectoryTypeId, "all"> {
	return TYPE_OF_KIND[kind] ?? "tools";
}

/** The type a ?type= value names, or All for anything unknown. */
export function parseDirectoryType(value: string | undefined): DirectoryType {
	return (
		DIRECTORY_TYPES.find((type) => type.id === value) ?? DIRECTORY_TYPES[0]
	);
}

/**
 * How many entries there are in all, from the count of each type; undefined
 * while a count is missing. The agents are left out: they are tools too.
 */
export function countOfEverything(
	counts: Partial<Record<DirectoryTypeId, number>>
): number | undefined {
	let sum = 0;
	for (const { id } of DIRECTORY_TYPES) {
		const count = counts[id];
		if (id === "all" || id === "agents") {
			continue;
		}
		if (count === undefined) {
			return;
		}
		sum += count;
	}
	return sum;
}

/**
 * How the Components type lists: its libraries, each opening its own
 * gallery (the default), or every component of every library in one list
 * (?view=all).
 */
export type ComponentsView = "libraries" | "all";

/** The view a ?view= value names. Only the Components type has "all". */
export function parseComponentsView(
	type: DirectoryTypeId,
	value: string | undefined
): ComponentsView {
	return type === "components" && value === "all" ? "all" : "libraries";
}

/**
 * The orders of a directory list, each with the name its menu shows. "best"
 * is the order of a search, which only a list with a search has. "mix"
 * is the list of every component taking turns between its libraries; the
 * rest are orders of the list API: newest in the catalog, last changed
 * (a repository's last push, a component's last change), most GitHub stars.
 */
export const DIRECTORY_SORT_LABELS = {
	best: "Best match",
	mix: "Mixed",
	newest: "Newest",
	updated: "Recently updated",
	stars: "Most stars",
} as const;

export type DirectorySort = keyof typeof DIRECTORY_SORT_LABELS;

const LIST_SORTS: readonly DirectorySort[] = ["newest", "updated", "stars"];
/** Single components have no stars of their own; their list opens mixed. */
const EVERY_COMPONENT_SORTS: readonly DirectorySort[] = [
	"mix",
	"updated",
	"newest",
];

/**
 * The orders a view offers. The first is the one it opens in: with a search
 * (`q`) that is the best match.
 */
export function directorySorts(
	type: DirectoryTypeId,
	view: ComponentsView = "libraries",
	q?: string
): readonly DirectorySort[] {
	const sorts =
		type === "components" && view === "all"
			? EVERY_COMPONENT_SORTS
			: LIST_SORTS;
	return q?.trim() ? ["best", ...sorts] : sorts;
}

/** The order a ?sort= value names in a view, or the one the view opens in. */
export function parseDirectorySort(
	type: DirectoryTypeId,
	view: ComponentsView,
	value: string | undefined,
	q?: string
): DirectorySort {
	const sorts = directorySorts(type, view, q);
	return sorts.find((sort) => sort === value) ?? sorts[0];
}

export interface DirectoryQuery {
	category?: string;
	page?: number;
	q?: string;
	sort?: DirectorySort;
	type?: DirectoryTypeId;
	view?: ComponentsView;
}

/** A shareable directory link; empty filters are left out. */
export function directoryHref(query: DirectoryQuery = {}): string {
	const params = new URLSearchParams();
	if (query.type && query.type !== "all") {
		params.set("type", query.type);
	}
	// Single components have no categories of their own, so the list of
	// every component carries the view and never a category.
	const everyComponent = query.type === "components" && query.view === "all";
	if (everyComponent) {
		params.set("view", "all");
	}
	if (query.category && !everyComponent) {
		params.set("category", query.category);
	}
	const q = query.q?.trim();
	if (q) {
		params.set("q", q);
	}
	// The order a view opens in is left out, and so is one it does not offer:
	// a link from the libraries by stars to every component opens mixed.
	const sorts = directorySorts(
		query.type ?? "all",
		everyComponent ? "all" : "libraries",
		q
	);
	if (query.sort && query.sort !== sorts[0] && sorts.includes(query.sort)) {
		params.set("sort", query.sort);
	}
	if (query.page && query.page > 1) {
		params.set("page", String(query.page));
	}
	const search = params.toString();
	return search ? `${DIRECTORY_PATH}?${search}` : DIRECTORY_PATH;
}

/**
 * What an empty list says. A page past the last one is not an empty list, and
 * only a chosen category is named.
 */
export function emptyDirectoryTitle(list: {
	category?: string;
	noun: string;
	page: number;
	q?: string;
	total: number;
}): string {
	if (list.page > 1 && list.total > 0) {
		return `This list ends before page ${list.page.toLocaleString("en-US")}.`;
	}
	if (list.q) {
		return `Nothing matches "${list.q}" here yet.`;
	}
	return list.category
		? `No ${list.noun} in this category yet.`
		: `No ${list.noun} here yet.`;
}
