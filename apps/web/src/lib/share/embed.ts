import type { BadgeSize, BadgeTheme } from "../../components/share/badge-svg";
import { SITE_URL } from "../site";
import { absoluteUrl, buildShareUrl } from "./links";

/**
 * Badges, embed cards and oEmbed: which listings have them, their addresses
 * and the checks on what comes in from other sites.
 */

/** Listings with a badge and an embed card, by the name used in their URLs. */
export const LISTING_KINDS = [
	"tool",
	"skill",
	"mcp",
	"library",
	"publisher",
] as const;

export type ListingKind = (typeof LISTING_KINDS)[number];

const LISTING_PATHS: Record<ListingKind, string> = {
	tool: "/tools",
	skill: "/skills",
	mcp: "/mcp",
	library: "/libraries",
	publisher: "/publishers",
};

/** Shown in small capitals on the embed card. */
export const LISTING_LABELS: Record<ListingKind, string> = {
	tool: "Tool",
	skill: "Agent skill",
	mcp: "MCP server",
	library: "Component library",
	publisher: "Publisher",
};

const SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]{0,199}$/i;
const NOT_REF_CHARACTERS = /[^A-Za-z0-9_-]+/g;
const SVG_SUFFIX = /\.svg$/;
const WWW = /^www\./;

export function isListingKind(value: string): value is ListingKind {
	return (LISTING_KINDS as readonly string[]).includes(value);
}

export function isListingSlug(value: string): boolean {
	return SLUG_PATTERN.test(value);
}

/** The kind and slug of a badge or embed request, or null for anything else. */
export function parseListing(
	kind: string,
	slug: string
): { kind: ListingKind; slug: string } | null {
	return isListingKind(kind) && isListingSlug(slug) ? { kind, slug } : null;
}

/** `fernwright.svg` to `fernwright`; null without the suffix. */
export function slugFromSvgFile(file: string): string | null {
	return SVG_SUFFIX.test(file) ? file.replace(SVG_SUFFIX, "") : null;
}

export function listingPath(kind: ListingKind, slug: string): string {
	return `${LISTING_PATHS[kind]}/${encodeURIComponent(slug)}`;
}

/** The `ref` of a badge link: `badge-<slug>`, cut to the characters a ref may hold. */
export function badgeRef(slug: string): string {
	return `badge-${slug.replace(NOT_REF_CHARACTERS, "-")}`.slice(0, 64);
}

/** Where a badge links to: the listing with `ref=badge-<slug>&utm_source=badge`. */
export function badgeLinkUrl(
	kind: ListingKind,
	slug: string,
	base: string = SITE_URL
): string {
	return buildShareUrl(listingPath(kind, slug), {
		source: "badge",
		medium: "badge",
		campaign: kind,
		ref: badgeRef(slug),
		base,
	});
}

/** Where an embed card links to. */
export function embedLinkUrl(
	kind: ListingKind,
	slug: string,
	base: string = SITE_URL
): string {
	return buildShareUrl(listingPath(kind, slug), {
		source: "embed",
		medium: "embed",
		campaign: kind,
		base,
	});
}

export type { BadgeSize, BadgeTheme } from "../../components/share/badge-svg";

export interface BadgeOptions {
	count: boolean;
	size: BadgeSize;
	theme: BadgeTheme;
}

/** The public badge address. Defaults are left out so the common one is short. */
export function badgeImageUrl(
	kind: ListingKind,
	slug: string,
	{ theme, size, count }: BadgeOptions,
	base: string = SITE_URL
): string {
	const url = new URL(
		absoluteUrl(`/api/badge/${kind}/${encodeURIComponent(slug)}.svg`, base)
	);
	if (theme === "dark") {
		url.searchParams.set("theme", "dark");
	}
	if (size === "small") {
		url.searchParams.set("size", "small");
	}
	if (count) {
		url.searchParams.set("count", "1");
	}
	return url.toString();
}

/** Badge options from a query string: unknown values fall back to the defaults. */
export function parseBadgeOptions(params: URLSearchParams): BadgeOptions {
	return {
		theme: params.get("theme") === "dark" ? "dark" : "light",
		size: params.get("size") === "small" ? "small" : "regular",
		count: params.get("count") === "1",
	};
}

/** The embed card address, light unless asked for dark. */
export function embedFrameUrl(
	kind: ListingKind,
	slug: string,
	theme: BadgeTheme = "light",
	base: string = SITE_URL
): string {
	const url = new URL(
		absoluteUrl(`/embed/${kind}/${encodeURIComponent(slug)}`, base)
	);
	if (theme === "dark") {
		url.searchParams.set("theme", "dark");
	}
	return url.toString();
}

/**
 * The listing behind a page address on this site, for oEmbed. Only this
 * site's host, only `/<list>/<slug>` of a listing; null for anything else.
 */
export function parseListingUrl(
	value: string,
	base: string = SITE_URL
): { kind: ListingKind; slug: string } | null {
	if (value.length > 2048 || !URL.canParse(value)) {
		return null;
	}
	const url = new URL(value);
	const site = new URL(base);
	const host = url.hostname.replace(WWW, "");
	if (
		!["http:", "https:"].includes(url.protocol) ||
		host !== site.hostname.replace(WWW, "")
	) {
		return null;
	}
	const parts = url.pathname.split("/").filter(Boolean);
	if (parts.length !== 2) {
		return null;
	}
	const [list, rawSlug] = parts as [string, string];
	const kind = LISTING_KINDS.find((k) => LISTING_PATHS[k] === `/${list}`);
	let slug: string;
	try {
		slug = decodeURIComponent(rawSlug);
	} catch {
		return null;
	}
	return kind && isListingSlug(slug) ? { kind, slug } : null;
}

const HTML_ESCAPES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"'": "&#39;",
};
const HTML_SPECIAL = /[&<>"']/g;

/** Text or an attribute value made safe for HTML. */
export function escapeHtml(value: string): string {
	return value.replace(HTML_SPECIAL, (c) => HTML_ESCAPES[c] ?? c);
}

export const EMBED_SIZE = { width: 400, height: 168, minWidth: 280 } as const;

/** The iframe code people paste, also the `html` of the oEmbed answer. */
export function embedIframeHtml(
	frameUrl: string,
	name: string,
	width: number = EMBED_SIZE.width
): string {
	return `<iframe src="${escapeHtml(frameUrl)}" title="${escapeHtml(name)} on Update Night" width="${width}" height="${EMBED_SIZE.height}" style="border:0;max-width:100%" loading="lazy"></iframe>`;
}

// No thumbnail_url: the spec wants its size with it, and a logo's size is not known.
export interface OEmbedCard {
	name: string;
}

/**
 * The oEmbed answer (type rich) for a listing. The width follows `maxwidth`
 * between the card's smallest and its natural width.
 */
export function oembedResponse(
	listing: { kind: ListingKind; slug: string },
	card: OEmbedCard,
	{
		maxwidth,
		theme = "light",
		base = SITE_URL,
	}: { base?: string; maxwidth?: number; theme?: BadgeTheme } = {}
) {
	const width =
		maxwidth && Number.isFinite(maxwidth)
			? Math.max(
					EMBED_SIZE.minWidth,
					Math.min(EMBED_SIZE.width, Math.floor(maxwidth))
				)
			: EMBED_SIZE.width;
	return {
		version: "1.0",
		type: "rich",
		provider_name: "Update Night",
		provider_url: absoluteUrl("/", base),
		title: card.name,
		html: embedIframeHtml(
			embedFrameUrl(listing.kind, listing.slug, theme, base),
			card.name,
			width
		),
		width,
		height: EMBED_SIZE.height,
		cache_age: 86_400,
	};
}
