/**
 * The web app the search card links to. The one place the MCP search page
 * names it. It is the address the app answers on today; once the app moves,
 * this address answers with a redirect to the new one.
 */
export const SITE_URL = "https://app.updatenight.com";

export interface EntryLinkFields {
	componentLibrarySlug?: string;
	componentSlug?: string;
	kind: string;
	slug: string;
}

/**
 * The page of a catalog entry on the web app. The paths follow entryPagePath
 * (packages/types/src/entry-path.ts), copied because this package has its own
 * bun.lock outside the root workspaces (apps/*, packages/*) and so cannot
 * depend on @updatenight/types.
 */
export function entryUrl(item: EntryLinkFields): string {
	if (
		item.kind === "component" &&
		item.componentLibrarySlug &&
		item.componentSlug
	) {
		return `${SITE_URL}/libraries/${encodeURIComponent(item.componentLibrarySlug)}/${encodeURIComponent(item.componentSlug)}`;
	}
	if (item.kind === "component-library") {
		return `${SITE_URL}/libraries/${encodeURIComponent(item.slug)}`;
	}
	const section = item.kind === "mcp" ? "mcp" : `${item.kind}s`;
	return `${SITE_URL}/${section}/${encodeURIComponent(item.slug)}`;
}
