import type { Metadata } from "next";

/** Name of the site in titles, Open Graph and structured data. */
export const SITE_NAME = "Update Night";

/** The default share card for pages without a card of their own. */
export const DEFAULT_OG_IMAGE = "/og";

/** Size every card under app/og renders at. */
export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;

/** Search snippets are cut near this length, so descriptions stop before it. */
export const DESCRIPTION_MAX = 160;

/**
 * People pages and posts are not launched yet, so they stay out of the index.
 * Setting this to true opens them to search engines and the sitemap in one
 * place. The stacks, projects, talent and events sections open on their own
 * once they have real content (src/lib/community-sections.ts).
 */
export const COMMUNITY_INDEXABLE = false;

/**
 * News item pages (app/news/[id]) are indexed, listed in the sitemap index
 * (news-<page>.xml) and, for the last 48 hours, in the Google News sitemap.
 * Setting this to false takes them out of all three in one place.
 */
export const NEWS_ITEMS_INDEXABLE = true;

/** Robots value of a page that must not be indexed but whose links count. */
export const NOINDEX_FOLLOW: NonNullable<Metadata["robots"]> = {
	index: false,
	follow: true,
};

/**
 * The RSS feed of the whole site (the news), linked from the head of every
 * page. /feed.xml serves the same feed for readers that guess that path.
 */
export const SITE_FEED = {
	rss: "/rss.xml",
	alias: "/feed.xml",
	title: `${SITE_NAME} news`,
} as const;

type AlternateTypes = NonNullable<NonNullable<Metadata["alternates"]>["types"]>;

/** The head link of the site feed, for metadata `alternates.types`. */
export const SITE_FEED_ALTERNATE = {
	"application/rss+xml": [{ url: SITE_FEED.rss, title: SITE_FEED.title }],
} satisfies AlternateTypes;

export interface FeedLinks {
	atom?: string;
	json?: string;
	rss?: string;
}

export interface BuildMetadataInput {
	/** Use the title as is, without the "| Update Night" template. */
	absoluteTitle?: boolean;
	description?: string | null;
	/** Feeds to link with rel="alternate" in the head. */
	feeds?: FeedLinks;
	/**
	 * Site path of the share card, an app/og route, or the absolute address of
	 * a picture in the size of one. Defaults to "/og".
	 */
	image?: string;
	imageAlt?: string;
	modifiedTime?: string;
	/** Keep the page out of the index; links on it are still followed. */
	noindex?: boolean;
	/** Canonical site path of the page, starting with "/". */
	path: string;
	publishedTime?: string;
	title: string;
	type?: "article" | "profile" | "website";
}

const WHITESPACE = /\s+/g;
const QUERY_OR_HASH = /[?#].*$/;
const TRAILING_SLASHES = /\/+$/;
const PAGE_QUERY = /\?page=\d+$/;
/** Query keys other sites and mailers add to a link; the page ignores them. */
const TRACKING_KEY =
	/^(?:utm_[a-z_]+|ref|fbclid|gclid|msclkid|mc_cid|mc_eid)$/i;
/** What is left at the end when a cut falls inside an emoji. */
const HALF_EMOJI = /\u200d?[\ud800-\udbff]?$/;
const TRAILING_PUNCTUATION = /[\s,.;:]+$/;

/** Collapse whitespace and cut at a word boundary near DESCRIPTION_MAX. */
export function clampDescription(
	text: string | null | undefined,
	max = DESCRIPTION_MAX
): string | undefined {
	const clean = (text ?? "").replace(WHITESPACE, " ").trim();
	if (!clean) {
		return;
	}
	if (clean.length <= max) {
		return clean;
	}
	// Room for the three dots, so the result is never longer than max.
	const cut = clean.slice(0, max - 3).replace(HALF_EMOJI, "");
	const lastSpace = cut.lastIndexOf(" ");
	const head = lastSpace > max / 2 ? cut.slice(0, lastSpace) : cut;
	return `${head.replace(TRAILING_PUNCTUATION, "")}...`;
}

/**
 * The canonical form of a site path: no query, no fragment, no trailing
 * slash (except the root), always starting with "/".
 */
export function canonicalPath(path: string): string {
	const bare = path.replace(QUERY_OR_HASH, "").replace(TRAILING_SLASHES, "");
	if (!bare) {
		return "/";
	}
	return bare.startsWith("/") ? bare : `/${bare}`;
}

/**
 * Page metadata in one shape for every public route: title, description,
 * canonical, Open Graph and Twitter card pointing at an app/og image, robots
 * and feed links. URLs stay site relative; metadataBase in the root layout
 * (SITE_URL) makes them absolute.
 */
export function buildMetadata(input: BuildMetadataInput): Metadata {
	// A page number query is the one query a canonical keeps.
	const pageQuery = input.path.match(PAGE_QUERY)?.[0] ?? "";
	const path = `${canonicalPath(input.path)}${pageQuery}`;
	const description = clampDescription(input.description);
	const image = input.image ?? DEFAULT_OG_IMAGE;
	const imageAlt = input.imageAlt ?? input.title;
	// A page sets its own alternates, which replace those of the root layout,
	// so the site feed is linked here too, after the feed of the page.
	const types: AlternateTypes = {
		"application/rss+xml": [
			...(input.feeds?.rss && input.feeds.rss !== SITE_FEED.rss
				? [{ url: input.feeds.rss, title: input.title }]
				: []),
			...SITE_FEED_ALTERNATE["application/rss+xml"],
		],
	};
	if (input.feeds?.atom) {
		types["application/atom+xml"] = input.feeds.atom;
	}
	if (input.feeds?.json) {
		types["application/feed+json"] = input.feeds.json;
	}
	const type = input.type ?? "website";
	const openGraph: NonNullable<Metadata["openGraph"]> = {
		type,
		siteName: SITE_NAME,
		url: path,
		title: input.title,
		description,
		images: [{ url: image, ...OG_IMAGE_SIZE, alt: imageAlt }],
		...(type === "article"
			? {
					publishedTime: input.publishedTime,
					modifiedTime: input.modifiedTime,
				}
			: {}),
	};
	return {
		title: input.absoluteTitle ? { absolute: input.title } : input.title,
		description,
		alternates: { canonical: path, types },
		openGraph,
		twitter: {
			card: "summary_large_image",
			title: input.title,
			description,
			images: [image],
		},
		robots: input.noindex ? NOINDEX_FOLLOW : { index: true, follow: true },
	};
}

export type SearchParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined): string | undefined {
	return Array.isArray(value) ? value[0] : value;
}

/** Page number of a paginated list; 1 for a missing or invalid value. */
export function listPageNumber(searchParams: SearchParams | undefined): number {
	const page = Number(firstValue(searchParams?.page));
	return Number.isInteger(page) && page > 1 ? page : 1;
}

/**
 * True when a list page is shown with a filter, sort or search. Those
 * variants repeat entries of the main list, so they are not indexed and
 * their canonical is the main list. The page number alone is no variant, and
 * neither is a tracking key: `/news?utm_source=x` shows the plain list.
 */
export function isListVariant(searchParams: SearchParams | undefined): boolean {
	if (!searchParams) {
		return false;
	}
	return Object.entries(searchParams).some(
		([key, value]) =>
			key !== "page" && !TRACKING_KEY.test(key) && Boolean(firstValue(value))
	);
}

export interface ListMetadataInput extends Omit<BuildMetadataInput, "noindex"> {
	/** The list has no items, so the page is too thin to index. */
	empty?: boolean;
}

/**
 * Metadata of a list page for the query it is shown with. The plain list is
 * indexed. Filtered, sorted or searched variants and empty lists are not,
 * and point their canonical at the plain list. Page 2 and later point the
 * canonical at themselves, because they hold other entries than page 1.
 */
export function buildListMetadata(
	input: ListMetadataInput,
	searchParams?: SearchParams
): Metadata {
	const { empty, ...rest } = input;
	const variant = isListVariant(searchParams);
	const page = listPageNumber(searchParams);
	const base = canonicalPath(rest.path);
	if (!variant && page > 1) {
		return buildMetadata({
			...rest,
			title: `${rest.title} (page ${page})`,
			path: `${base}?page=${page}`,
			noindex: empty,
		});
	}
	return buildMetadata({ ...rest, path: base, noindex: variant || empty });
}
