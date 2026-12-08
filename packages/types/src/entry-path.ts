/**
 * Where the page of a catalog entry lives on the web app. One place for the
 * sitemap, the IndexNow pings and the links in emails.
 */
const ENTRY_PAGE_PREFIX: Record<string, string> = {
	tool: "/tools",
	skill: "/skills",
	mcp: "/mcp",
	"component-library": "/libraries",
};

export interface EntryPathFields {
	componentLibrarySlug?: string;
	componentSlug?: string;
	kind: string;
	slug: string;
}

/**
 * The path of the entry's page, for example "/tools/bun" or
 * "/libraries/shadcn-ui/button". Null when the entry has no page: an unknown
 * kind, or a component without its library.
 */
export function entryPagePath(entry: EntryPathFields): string | null {
	if (entry.kind === "component") {
		if (!(entry.componentLibrarySlug && entry.componentSlug)) {
			return null;
		}
		return `/libraries/${encodeURIComponent(entry.componentLibrarySlug)}/${encodeURIComponent(entry.componentSlug)}`;
	}
	const prefix = ENTRY_PAGE_PREFIX[entry.kind];
	return prefix ? `${prefix}/${encodeURIComponent(entry.slug)}` : null;
}
