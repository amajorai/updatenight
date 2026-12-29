import type { PageResult } from "@updatenight/types";
import type { PublicSecurityAdvisory } from "@updatenight/types/security-advisories";
import { absoluteUrl } from "@/src/lib/json-ld";
import { publicFetch } from "@/src/lib/public-api";
import { SECURITY_PATH } from "@/src/lib/security";
import type { SitemapPath } from "@/src/lib/seo/sitemap";

/** What search engines read about the security incidents page. */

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

/** The page for the sitemap, only while it has something to show. */
export async function loadSecuritySitemap(): Promise<SitemapPath[]> {
	return (await hasSecurityAdvisories())
		? [{ path: SECURITY_PATH, priority: "0.6" }]
		: [];
}
