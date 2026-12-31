import { publicFetch } from "@/src/lib/public-api";
import { LLMS_FULL_PER_KIND, LLMS_SECTIONS, type LlmsSection } from "./llms";
import { FEED_REVALIDATE, sitemapItemsOf } from "./sitemap-data";

interface ApiLlmsEntry {
	description?: string;
	name: string;
	slug: string;
	tagline?: string;
}

/** The newest published entries of each kind. Throws when the API is down. */
export function loadLlmsSections(): Promise<LlmsSection[]> {
	return Promise.all(
		LLMS_SECTIONS.map(async (section) => {
			const path = `/api/entries?kind=${section.kind}&limit=${LLMS_FULL_PER_KIND}&withTotal=false`;
			const data = await publicFetch<unknown>(path, {
				revalidate: FEED_REVALIDATE,
			});
			const items = sitemapItemsOf<ApiLlmsEntry>(data, path);
			return {
				title: section.title,
				path: section.path,
				entries: items.map((item) => ({
					name: item.name,
					path: `${section.path}/${encodeURIComponent(item.slug)}`,
					summary: item.tagline || item.description,
				})),
			};
		})
	);
}
