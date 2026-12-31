/**
 * Source 2 of component discovery: the sitemap of the library site, one
 * sitemap index level deep.
 */
import {
	isSkippedComponentSlug,
	nameFromSlug,
	toComponentSlug,
} from "./names.ts";

const LOC_RE = /<loc>\s*([\s\S]*?)\s*<\/loc>/gi;
const SITEMAP_INDEX_RE = /<sitemapindex\b/i;
const CDATA_RE = /^<!\[CDATA\[([\s\S]*)\]\]>$/;
const TRAILING_SLASHES_RE = /\/+$/;
const WWW_PREFIX_RE = /^www\./;
/** Path prefixes a component page sits under, most specific first. */
const COMPONENT_PATH_PREFIXES = ["/docs/components/", "/components/", "/ui/"];
/** A route of the site's own code, such as "[...not-found]", is no page. */
const ROUTE_PATTERN_RE = /[[\]{}*]|^:/;
const MAX_CHILD_SITEMAPS = 8;
const CHILD_SITEMAP_HINT_RE = /component|docs|ui|page/i;

export interface ComponentPageLink {
	name: string;
	slug: string;
	url: string;
}

export interface ParsedSitemap {
	/** Child sitemaps of a sitemap index, on the same site. */
	children: string[];
	urls: string[];
}

function decodeXml(value: string): string {
	const cdata = CDATA_RE.exec(value)?.[1];
	return (cdata ?? value)
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&amp;/g, "&")
		.trim();
}

/** Strips a leading `www.` so `www.example.com` and `example.com` match. */
export function siteHost(hostname: string): string {
	return hostname.toLowerCase().replace(WWW_PREFIX_RE, "");
}

export function isSameSite(a: URL, b: URL): boolean {
	return siteHost(a.hostname) === siteHost(b.hostname);
}

/**
 * Reads the `<loc>` values of a sitemap or sitemap index. Child sitemaps are
 * kept only on the same site, those that look like docs or component maps
 * first, at most eight.
 */
export function parseSitemap(xml: string, sitemapUrl: string): ParsedSitemap {
	const base = new URL(sitemapUrl);
	const locs: string[] = [];
	for (const match of xml.matchAll(LOC_RE)) {
		const value = decodeXml(match[1] ?? "");
		try {
			const url = new URL(value, base);
			if (url.protocol === "https:" && isSameSite(url, base)) {
				locs.push(url.href);
			}
		} catch {
			// not a URL: skip
		}
	}
	if (!SITEMAP_INDEX_RE.test(xml)) {
		return { children: [], urls: locs };
	}
	const hinted = locs.filter((loc) =>
		CHILD_SITEMAP_HINT_RE.test(new URL(loc).pathname)
	);
	const others = locs.filter((loc) => !hinted.includes(loc));
	return {
		children: [...hinted, ...others].slice(0, MAX_CHILD_SITEMAPS),
		urls: [],
	};
}

/** The component a path segment names, if it names one. */
function componentSlugOf(segment: string): string | undefined {
	let decoded: string;
	try {
		decoded = decodeURIComponent(segment);
	} catch {
		return;
	}
	const slug = ROUTE_PATTERN_RE.test(decoded)
		? undefined
		: toComponentSlug(decoded);
	return slug && !isSkippedComponentSlug(slug) ? slug : undefined;
}

/**
 * Component pages among sitemap URLs: one path segment right after
 * `/docs/components/`, `/components/` or `/ui/`. A slug found under more
 * than one prefix keeps the most specific prefix.
 */
export function componentPagesFromUrls(
	urls: readonly string[],
	maxComponents: number
): ComponentPageLink[] {
	const found = new Map<string, { link: ComponentPageLink; rank: number }>();
	for (const value of urls) {
		let url: URL;
		try {
			url = new URL(value);
		} catch {
			continue;
		}
		const path = url.pathname.replace(TRAILING_SLASHES_RE, "");
		const rank = COMPONENT_PATH_PREFIXES.findIndex((prefix) =>
			path.startsWith(prefix)
		);
		const prefix = COMPONENT_PATH_PREFIXES[rank];
		if (!prefix) {
			continue;
		}
		const segment = path.slice(prefix.length);
		if (!segment || segment.includes("/")) {
			continue;
		}
		const slug = componentSlugOf(segment);
		if (!slug) {
			continue;
		}
		const previous = found.get(slug);
		if (previous && previous.rank <= rank) {
			continue;
		}
		if (!previous && found.size >= maxComponents) {
			continue;
		}
		url.pathname = path;
		url.search = "";
		url.hash = "";
		found.set(slug, {
			link: { name: nameFromSlug(slug), slug, url: url.href },
			rank,
		});
	}
	return [...found.values()].map((item) => item.link);
}
