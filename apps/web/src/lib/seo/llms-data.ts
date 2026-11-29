import { publicFetch } from "@/src/lib/public-api";
import { itemsOf } from "./api-shape";
import { LLMS_FULL_PER_KIND, LLMS_SECTIONS, type LlmsSection } from "./llms";
import { SEO_REVALIDATE } from "./sitemap-data";

interface ApiLlmsEntry {
	description?: string;
	name: string;
	slug: string;
	tagline?: string;
}

/** The newest published entries of each kind; an empty list when the API is down. */
export function loadLlmsSections(): Promise<LlmsSection[]> {
	return Promise.all(
		LLMS_SECTIONS.map(async (section) => {
			let items: ApiLlmsEntry[] = [];
			try {
				const data = await publicFetch<unknown>(
					`/api/entries?kind=${section.kind}&limit=${LLMS_FULL_PER_KIND}&withTotal=false`,
					{ revalidate: SEO_REVALIDATE }
				);
				items = itemsOf<ApiLlmsEntry>(data);
			} catch {
				// API down (also during a build): the section keeps its link.
			}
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
