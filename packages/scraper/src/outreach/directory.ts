/**
 * What outreach reads from Update Night's own directory: whether a project
 * is listed and unclaimed (P1) or not listed (P2), its page and category
 * URLs, and its views. Facts in emails come only from here.
 */

export interface DirectoryEntry {
	categoryName: string | null;
	categorySlug: string | null;
	/** True when a publisher, org or brand claim owns the entry. */
	claimed: boolean;
	homepageUrl: string | null;
	id: string;
	/** "tool", "skill" or "mcp": the URL path of its page. */
	kind: string;
	name: string;
	published: boolean;
	slug: string;
}

export interface OutreachDirectory {
	/** One of our catalog categories, by its name or slug, or null. */
	category(value: string): { name: string; slug: string } | null;
	entryById(id: string): Promise<DirectoryEntry | null>;
	/** The entry a listing URL points at, by its slug. */
	entryByListingUrl(listingUrl: string): Promise<DirectoryEntry | null>;
	/** True when an entry already lists this site (P2 must not be listed). */
	isListed(input: { domain: string; name: string }): Promise<boolean>;
	/**
	 * Unique, bot-filtered views of the entry in the last 30 days, or null
	 * when views are not bot-filtered (then no number is quoted).
	 */
	views30d(entryId: string, now: Date): Promise<number | null>;
}

const LISTING_PATH_RE = /^\/(tools|skills|mcp)\/([a-z0-9][a-z0-9-]*)\/?$/i;
const KIND_PATHS: Record<string, string> = {
	tool: "tools",
	skill: "skills",
	mcp: "mcp",
};

/** The entry slug of a listing URL on our own site, or null. */
export function listingSlug(
	listingUrl: string,
	siteUrl: string
): string | null {
	try {
		const url = new URL(listingUrl);
		if (url.origin !== new URL(siteUrl).origin) {
			return null;
		}
		const match = LISTING_PATH_RE.exec(url.pathname);
		const slug = match?.[2]?.toLowerCase();
		return slug && slug !== "category" ? slug : null;
	} catch {
		return null;
	}
}

function kindPath(kind: string): string {
	return KIND_PATHS[kind] ?? "tools";
}

/** Our listing URL of an entry. */
export function listingUrlFor(
	entry: Pick<DirectoryEntry, "kind" | "slug">,
	siteUrl: string
): string {
	return new URL(
		`/${kindPath(entry.kind)}/${encodeURIComponent(entry.slug)}`,
		siteUrl
	).href;
}

/** Our category page URL for a kind (P2 projects are tools by default). */
export function categoryUrlFor(
	categorySlug: string,
	siteUrl: string,
	kind = "tool"
): string {
	return new URL(
		`/${kindPath(kind)}/category/${encodeURIComponent(categorySlug)}`,
		siteUrl
	).href;
}
