import type { MetadataRoute } from "next";
import { publicFetch } from "@/src/lib/public-api";
import { SITE_URL } from "@/src/lib/site";

// Rebuild the sitemap at most once an hour.
export const revalidate = 3600;

interface SitemapPath {
	lastmod?: string;
	path: string;
	priority: string;
}

const STATIC_PATHS: SitemapPath[] = [
	{ path: "/", priority: "1.0" },
	{ path: "/tools", priority: "0.9" },
	{ path: "/skills", priority: "0.9" },
	{ path: "/mcp", priority: "0.9" },
	{ path: "/libraries", priority: "0.9" },
	{ path: "/news", priority: "0.8" },
	{ path: "/publishers", priority: "0.8" },
	{ path: "/deals", priority: "0.8" },
	{ path: "/pricing", priority: "0.7" },
];

function toSitemapItem(item: SitemapPath): MetadataRoute.Sitemap[number] {
	return {
		url: item.path === "/" ? SITE_URL : `${SITE_URL}${item.path}`,
		lastModified: item.lastmod,
		priority: Number(item.priority),
	};
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	let dynamicPaths: SitemapPath[] = [];
	try {
		const data = await publicFetch<{
			entries: SitemapPath[];
			publishers: SitemapPath[];
		}>("/api/sitemap.json", { revalidate });
		dynamicPaths = [...data.entries, ...data.publishers];
	} catch {
		// API down (also during a build without the API): serve the static
		// routes now; the next revalidation adds the entries.
	}
	return [...STATIC_PATHS, ...dynamicPaths].map(toSitemapItem);
}
