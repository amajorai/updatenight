import { decodeEntities } from "./page-text.ts";

const MAX_BLOG_POSTS = 2;
export const COUNTRY_TLD_LENGTH = 2;

export const TRAILING_DOT_RE = /\.$/;
const ANCHOR_RE =
	/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
const TAG_RE = /<[^>]+>/g;
export const SPACE_RE = /\s+/g;
const TRAILING_SLASHES_RE = /\/+$/;

const SECOND_LEVEL_LABELS = new Set([
	"ac",
	"co",
	"com",
	"edu",
	"gov",
	"net",
	"or",
	"org",
]);

const PRICING_PATH_RE =
	/^(?:pricing|plans|plans-and-pricing|prices?|buy|purchase|upgrade|premium|pro)$/i;
const PRICING_TEXT_RE = /^(?:pricing|plans|prices|plans (?:&|and) pricing)$/i;
const DEALS_PATH_RE =
	/^(?:deals?|offers?|sale|promo(?:tions?)?|black-friday|cyber-monday|bfcm|holiday(?:-sale)?|discounts?|12-12|1212)$/i;
const DEALS_TEXT_RE =
	/\b(?:deals?|offers?|sale|promo|black\s+friday|cyber\s+monday|discounts?)\b/i;
const BLOG_PATH_RE =
	/^(?:blog|news|updates|announcements|newsroom|journal|articles)$/i;
const BLOG_TEXT_RE = /^(?:blog|news|updates|announcements|newsroom)$/i;
const BLOG_POST_RE =
	/\b(?:black[-\s]friday|cyber[-\s]monday|bfcm|12[.-]12|double[-\s]twelve|holiday|year[-\s]end|sale|deals?|discounts?|\d{1,2}\s?%\s?off|\d{1,2}-percent-off)\b/i;

export interface PageLink {
	text: string;
	url: string;
}

export interface DealLinks {
	blog?: string;
	deals?: string;
	pricing?: string;
}

/** The site a host belongs to: example.com for www.example.com. */
export function registrableDomain(hostname: string): string {
	const labels = hostname
		.toLowerCase()
		.replace(TRAILING_DOT_RE, "")
		.split(".")
		.filter(Boolean);
	const last = labels.at(-1) ?? "";
	const second = labels.at(-2) ?? "";
	const take =
		labels.length > 2 &&
		last.length === COUNTRY_TLD_LENGTH &&
		SECOND_LEVEL_LABELS.has(second)
			? 3
			: 2;
	return labels.slice(-take).join(".");
}

/** Whether `url` is an https page on the same site as `siteHost`. */
export function isOnSite(url: string, siteHost: string): boolean {
	try {
		const parsed = new URL(url);
		return (
			parsed.protocol === "https:" &&
			registrableDomain(parsed.hostname) === registrableDomain(siteHost)
		);
	} catch {
		return false;
	}
}

function anchorText(raw: string): string {
	return decodeEntities(raw.replace(TAG_RE, " ").replace(SPACE_RE, " "))
		.trim()
		.slice(0, 80);
}

/** Same-site https links of a page with their text, without query or hash. */
export function siteLinks(html: string, pageUrl: string): PageLink[] {
	const base = new URL(pageUrl);
	const links = new Map<string, PageLink>();
	for (const match of html.matchAll(ANCHOR_RE)) {
		const href = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
		let url: URL;
		try {
			url = new URL(href, base);
		} catch {
			continue;
		}
		if (!isOnSite(url.href, base.hostname)) {
			continue;
		}
		url.search = "";
		url.hash = "";
		if (!links.has(url.href)) {
			links.set(url.href, { text: anchorText(match[4] ?? ""), url: url.href });
		}
	}
	return [...links.values()];
}

function pathSegments(url: string): string[] {
	return new URL(url).pathname
		.replace(TRAILING_SLASHES_RE, "")
		.split("/")
		.filter(Boolean);
}

/**
 * The last path segment when the path is one to `depth` segments deep. The
 * home page itself (a "/#pricing" link) has none.
 */
function shallowSegment(url: string, depth: number): string | undefined {
	const segments = pathSegments(url);
	return segments.length > 0 && segments.length <= depth
		? segments.at(-1)
		: undefined;
}

function isPricingLink(link: PageLink): boolean {
	const segment = shallowSegment(link.url, 2);
	return (
		segment !== undefined &&
		(PRICING_PATH_RE.test(segment) || PRICING_TEXT_RE.test(link.text))
	);
}

function isDealsLink(link: PageLink): boolean {
	const segment = shallowSegment(link.url, 2);
	return (
		segment !== undefined &&
		(DEALS_PATH_RE.test(segment) || DEALS_TEXT_RE.test(link.text))
	);
}

function isBlogLink(link: PageLink): boolean {
	const segment = shallowSegment(link.url, 1);
	return (
		(segment !== undefined && BLOG_PATH_RE.test(segment)) ||
		(pathSegments(link.url).length === 1 && BLOG_TEXT_RE.test(link.text))
	);
}

/**
 * The pricing, deals and blog pages a home page links to: paths such as
 * /pricing, /plans, /deals, /blog, or nav links with those words.
 */
export function discoverDealLinks(html: string, pageUrl: string): DealLinks {
	const links = siteLinks(html, pageUrl);
	return {
		pricing: links.find(isPricingLink)?.url,
		deals: links.find(isDealsLink)?.url,
		blog: links.find(isBlogLink)?.url,
	};
}

/** Posts on a blog index whose link names a sale, at most two. */
export function blogDealPosts(html: string, pageUrl: string): string[] {
	const index = new URL(pageUrl);
	index.search = "";
	index.hash = "";
	return siteLinks(html, pageUrl)
		.filter(
			(link) =>
				link.url !== index.href &&
				pathSegments(link.url).length >= 2 &&
				(BLOG_POST_RE.test(link.text) ||
					BLOG_POST_RE.test(new URL(link.url).pathname.replaceAll("-", " ")))
		)
		.slice(0, MAX_BLOG_POSTS)
		.map((link) => link.url);
}
