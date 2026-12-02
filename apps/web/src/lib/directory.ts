import type { CatalogEntryKind } from "@updatenight/types";

/**
 * The one catalog directory. Tools, agent skills, MCP servers and component
 * libraries all live on /directory, and the type filter (?type=) picks one of
 * them. The old list pages (/tools, /skills, /mcp, /libraries) redirect here
 * with the matching type (see next.config.ts), so their links keep working.
 */
export const DIRECTORY_PATH = "/directory";

export const DIRECTORY_TYPES = [
	{ id: "all", label: "All", kind: undefined },
	{ id: "tools", label: "Tools", kind: "tool" },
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

export interface DirectoryQuery {
	category?: string;
	page?: number;
	q?: string;
	type?: DirectoryTypeId;
}

/** A shareable directory link; empty filters are left out. */
export function directoryHref(query: DirectoryQuery = {}): string {
	const params = new URLSearchParams();
	if (query.type && query.type !== "all") {
		params.set("type", query.type);
	}
	if (query.category) {
		params.set("category", query.category);
	}
	const q = query.q?.trim();
	if (q) {
		params.set("q", q);
	}
	if (query.page && query.page > 1) {
		params.set("page", String(query.page));
	}
	const search = params.toString();
	return search ? `${DIRECTORY_PATH}?${search}` : DIRECTORY_PATH;
}
