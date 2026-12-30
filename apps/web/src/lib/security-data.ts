import type { PageResult } from "@updatenight/types";
import type {
	AdvisoryEntryKind,
	PublicSecurityAdvisory,
} from "@updatenight/types/security-advisories";
import { absoluteUrl } from "@/src/lib/json-ld";
import { publicFetch } from "@/src/lib/public-api";
import { entrySecurityText, SECURITY_PATH } from "@/src/lib/security";
import type { SitemapPath } from "@/src/lib/seo/sitemap";

/** What other pages and search engines read about security incidents. */

/** The API lets its answer be kept this long too. */
const REVALIDATE_SECONDS = 300;

/** The first page of the list as structured data. The items are on GitHub. */
export function securityListJsonLd(
	items: readonly Pick<PublicSecurityAdvisory, "title" | "url">[],
	name: string
) {
	return {
		"@context": "https://schema.org",
		"@type": "ItemList",
		itemListElement: items.map((item, index) => ({
			"@type": "ListItem",
			name: item.title,
			position: index + 1,
			url: item.url,
		})),
		name,
		numberOfItems: items.length,
		url: absoluteUrl(SECURITY_PATH),
	};
}

/**
 * Whether any advisory is stored. While there is none, or the API cannot
 * say, the page is not indexed and not in the sitemap.
 */
export async function hasSecurityAdvisories(): Promise<boolean> {
	try {
		const { total } = await publicFetch<PageResult<PublicSecurityAdvisory>>(
			"/api/security-advisories",
			{ revalidate: REVALIDATE_SECONDS }
		);
		return total > 0;
	} catch {
		return false;
	}
}

/**
 * The line about known security problems for the page of an entry. Null when
 * there are none, and when the API cannot say.
 */
export async function loadEntrySecurity(kind: AdvisoryEntryKind, slug: string) {
	const query = new URLSearchParams({ entry: `${kind}:${slug}` });
	try {
		const { items, total } = await publicFetch<
			PageResult<PublicSecurityAdvisory>
		>(`/api/security-advisories?${query}`, { revalidate: REVALIDATE_SECONDS });
		const newest = items[0];
		// An API from before this filter answers the whole list.
		const own = newest?.entries.some(
			(entry) => entry.kind === kind && entry.slug === slug
		);
		return newest && own
			? {
					...entrySecurityText(total, newest),
					href: `${SECURITY_PATH}?${query}`,
				}
			: null;
	} catch {
		return null;
	}
}

/** The page for the sitemap, only while it has something to show. */
export async function loadSecuritySitemap(): Promise<SitemapPath[]> {
	return (await hasSecurityAdvisories())
		? [{ path: SECURITY_PATH, priority: "0.6" }]
		: [];
}
