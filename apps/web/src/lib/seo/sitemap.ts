import { ADS_ENABLED } from "../ads-flag";
import { COMMUNITY_INDEXABLE, NEWS_ITEMS_INDEXABLE } from "./metadata";
import { SITEMAP_EXTRA, type SitemapExtraEntry } from "./sitemap-extra";
import { escapeXml } from "./xml";

/**
 * The sitemap index and its files. app/sitemap.ts serves one file per id
 * (/sitemap/<id>.xml) through generateSitemaps, app/sitemap-index.xml serves
 * the index, and next.config rewrites /sitemap.xml to it. The parts come
 * from the API's /api/sitemap.json, published content only.
 */

/** URLs per sitemap file, under the protocol limit of 50,000. */
export const SITEMAP_PAGE_SIZE = 45_000;

/** One URL as the API sends it: a site path, an ISO date and a priority. */
export interface SitemapPath {
	lastmod?: string;
	path: string;
	priority: string;
}

/** Parts that come from the API, in index order. */
export const API_SITEMAP_PARTS = [
	"tools",
	"skills",
	"mcp",
	"libraries",
	"components",
	"publishers",
	"news",
	"people",
	"articles",
] as const;
export type ApiSitemapPart = (typeof API_SITEMAP_PARTS)[number];

/**
 * Parts that are only listed while their pages are indexable. People and
 * article pages are part of the community, which is not launched yet.
 */
const COMMUNITY_PARTS: readonly ApiSitemapPart[] = ["people", "articles"];

/** News item pages, listed while NEWS_ITEMS_INDEXABLE is on. */
const NEWS_PARTS: readonly ApiSitemapPart[] = ["news"];

export type SitemapCounts = Partial<Record<ApiSitemapPart, number>>;

const BASE_STATIC_PATHS: SitemapPath[] = [
	{ path: "/", priority: "1.0" },
	// One directory, one URL per type (the old list pages redirect here).
	{ path: "/directory", priority: "0.9" },
	{ path: "/directory?type=tools", priority: "0.9" },
	{ path: "/directory?type=agents", priority: "0.9" },
	{ path: "/directory?type=skills", priority: "0.9" },
	{ path: "/directory?type=mcp", priority: "0.9" },
	{ path: "/directory?type=components", priority: "0.9" },
	{ path: "/news", priority: "0.8" },
	{ path: "/publishers", priority: "0.8" },
	{ path: "/deals", priority: "0.8" },
	{ path: "/pricing", priority: "0.7" },
];

/**
 * Community section pages. Each is listed only while it is open, with enough
 * real entries (src/lib/community-sections.ts); a closed one is noindex.
 */
export const COMMUNITY_SITEMAP_PATHS: SitemapPath[] = [
	{ path: "/stacks", priority: "0.7" },
	{ path: "/projects", priority: "0.7" },
	{ path: "/talent", priority: "0.6" },
	{ path: "/events", priority: "0.6" },
	{ path: "/jobs", priority: "0.6" },
];

/**
 * Indexable pages that exist without any data. The advertising plans are
 * listed only while they are on (ads-flag); off, /advertise redirects home.
 * The community sections only while open (`openCommunity`, their list pages).
 */
export function staticSitemapPaths(
	ads: boolean,
	openCommunity: readonly string[] = []
): SitemapPath[] {
	return [
		...BASE_STATIC_PATHS,
		...COMMUNITY_SITEMAP_PATHS.filter((item) =>
			openCommunity.includes(item.path)
		),
		...(ads ? [{ path: "/advertise", priority: "0.5" }] : []),
		{ path: "/brand", priority: "0.4" },
		{ path: "/terms", priority: "0.2" },
		{ path: "/privacy", priority: "0.2" },
	];
}

/** The static part with every community section closed. */
export const STATIC_SITEMAP_PATHS: SitemapPath[] =
	staticSitemapPaths(ADS_ENABLED);
/** Parts listed when the API cannot say how many URLs each part has. */
const FALLBACK_PARTS: readonly ApiSitemapPart[] = [
	"tools",
	"skills",
	"mcp",
	"libraries",
	"components",
	"publishers",
	"news",
];

export interface SitemapIdOptions {
	communityIndexable?: boolean;
	extraCount?: number;
	newsIndexable?: boolean;
	pageSize?: number;
}

function partListed(
	part: ApiSitemapPart,
	options: { communityIndexable: boolean; newsIndexable: boolean }
) {
	if (COMMUNITY_PARTS.includes(part)) {
		return options.communityIndexable;
	}
	if (NEWS_PARTS.includes(part)) {
		return options.newsIndexable;
	}
	return true;
}

/**
 * Ids of the sitemap files: "static", then "<part>-<page>" for every part
 * with URLs (one file per pageSize URLs), then "extra-<page>" for the
 * programmatic pages of SITEMAP_EXTRA. Without counts (API down) every
 * always-on part gets its first file, so the index never loses a part.
 */
export function sitemapIds(
	counts: SitemapCounts | null,
	options: SitemapIdOptions = {}
): string[] {
	const pageSize = options.pageSize ?? SITEMAP_PAGE_SIZE;
	const listed = {
		communityIndexable: options.communityIndexable ?? COMMUNITY_INDEXABLE,
		newsIndexable: options.newsIndexable ?? NEWS_ITEMS_INDEXABLE,
	};
	const ids = ["static"];
	for (const part of API_SITEMAP_PARTS) {
		if (!partListed(part, listed)) {
			continue;
		}
		if (counts === null) {
			if (FALLBACK_PARTS.includes(part)) {
				ids.push(`${part}-0`);
			}
			continue;
		}
		const pages = Math.ceil((counts[part] ?? 0) / pageSize);
		for (let page = 0; page < pages; page += 1) {
			ids.push(`${part}-${page}`);
		}
	}
	const extraPages = Math.ceil(
		(options.extraCount ?? SITEMAP_EXTRA.length) / pageSize
	);
	for (let page = 0; page < extraPages; page += 1) {
		ids.push(`extra-${page}`);
	}
	return ids;
}

export type ParsedSitemapId =
	| { kind: "static" }
	| { kind: "extra"; page: number }
	| { kind: "part"; page: number; part: ApiSitemapPart };

const PART_ID = /^([a-z]+)-(\d+)$/;

/** The part and page of a sitemap id, or null for an id that cannot exist. */
export function parseSitemapId(id: string): ParsedSitemapId | null {
	if (id === "static") {
		return { kind: "static" };
	}
	const match = PART_ID.exec(id);
	if (!match) {
		return null;
	}
	const [, name, pageText] = match;
	const page = Number(pageText);
	if (name === "extra") {
		return { kind: "extra", page };
	}
	const part = API_SITEMAP_PARTS.find((item) => item === name);
	return part ? { kind: "part", part, page } : null;
}

/** SITEMAP_EXTRA entries in the API shape, one page of them. */
export function extraSitemapPaths(
	extra: readonly SitemapExtraEntry[],
	page: number,
	pageSize = SITEMAP_PAGE_SIZE
): SitemapPath[] {
	return extra.slice(page * pageSize, (page + 1) * pageSize).map((entry) => ({
		path: entry.path,
		lastmod: entry.lastModified,
		priority: String(entry.priority ?? 0.6),
	}));
}

/** Absolute URL of a site path; the root has no trailing slash. */
export function siteUrlFor(siteUrl: string, path: string): string {
	return path === "/" ? siteUrl : `${siteUrl}${path}`;
}

export interface SitemapItem {
	lastModified?: string;
	priority: number;
	url: string;
}

/**
 * Sitemap items for Next from API paths. A lastmod that is not a real date is
 * dropped rather than sent; paths that are not strings starting with "/" are
 * skipped.
 */
export function toSitemapItems(
	paths: readonly SitemapPath[],
	siteUrl: string
): SitemapItem[] {
	return paths.flatMap((item) => {
		if (typeof item.path !== "string" || !item.path.startsWith("/")) {
			return [];
		}
		const lastModified =
			item.lastmod && !Number.isNaN(Date.parse(item.lastmod))
				? item.lastmod
				: undefined;
		const priority = Number(item.priority);
		return [
			{
				url: siteUrlFor(siteUrl, item.path),
				lastModified,
				priority: Number.isFinite(priority) ? priority : 0.5,
			},
		];
	});
}

/** The sitemap index document listing every sitemap file. */
export function buildSitemapIndexXml(
	siteUrl: string,
	ids: readonly string[]
): string {
	const items = ids
		.map(
			(id) =>
				`  <sitemap>\n    <loc>${escapeXml(`${siteUrl}/sitemap/${id}.xml`)}</loc>\n  </sitemap>`
		)
		.join("\n");
	return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</sitemapindex>\n`;
}
