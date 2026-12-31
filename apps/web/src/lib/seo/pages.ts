import { PRICING_DESCRIPTION } from "@updatenight/config/pricing-tiers";
import type { Metadata } from "next";
import { MAX_LIST_PAGE } from "@/src/lib/list-page";
import {
	type BuildMetadataInput,
	buildListMetadata,
	buildMetadata,
	isListVariant,
	type ListMetadataInput,
	listPageNumber,
	type SearchParams,
	SITE_NAME,
} from "./metadata";

/**
 * Metadata of the main list pages. The pages themselves only export
 * `generateMetadata = <name>`, so their layout can change freely while the
 * SEO rules stay here.
 */

interface ListPageProps {
	searchParams?: Promise<SearchParams>;
}

export function listPageMetadata(input: ListMetadataInput) {
	return async function generateListMetadata({
		searchParams,
	}: ListPageProps): Promise<Metadata> {
		return buildListMetadata(input, searchParams ? await searchParams : {});
	};
}

/**
 * Metadata of a page that shows everything at once. It ignores a page number
 * in its address, so `?page=9` is no copy with a canonical of its own.
 */
export function singlePageMetadata(input: ListMetadataInput) {
	return async function generateSinglePageMetadata({
		searchParams,
	}: ListPageProps): Promise<Metadata> {
		return buildListMetadata(input, {
			...(await searchParams),
			page: undefined,
		});
	};
}

/** How many items one page of a list shows. */
type ItemsOnPage = (page: number) => Promise<number>;

/**
 * True for a page number after the last page of a list, which shows nothing.
 * Page 1 asks nothing, and a failed call never takes a page out of the index.
 */
async function isPastLastPage(
	page: number,
	itemsOnPage: ItemsOnPage | undefined
): Promise<boolean> {
	if (page > MAX_LIST_PAGE) {
		return true;
	}
	if (page === 1 || !itemsOnPage) {
		return false;
	}
	try {
		return (await itemsOnPage(page)) === 0;
	} catch {
		return false;
	}
}

export const TOOLS_FEED = "/tools/feed.xml";
export const NEWS_FEEDS = {
	rss: "/news/feed.xml",
	atom: "/news/atom.xml",
	json: "/news/feed.json",
} as const;

export const HOME_PAGE = {
	title: "The social network for builders",
	description:
		"Update Night is the social network for builders. Show what you're building, see what others ship, find tools and stay up to date on AI.",
	path: "/",
} satisfies ListMetadataInput;

export const LIST_PAGES = {
	tools: {
		title: "AI tools for developers",
		description:
			"Browse and discover tools for developers: frameworks, SDKs, libraries, and APIs, shared by the Update Night community.",
		path: "/tools",
		feeds: { rss: TOOLS_FEED },
	},
	skills: {
		title: "Agent skills",
		description:
			"Browse and discover agent skills, reusable prompt packages, and agent components for Claude, Codex and other coding agents.",
		path: "/skills",
	},
	mcp: {
		title: "MCP servers",
		description:
			"Browse and discover MCP servers and Model Context Protocol integrations for AI agents.",
		path: "/mcp",
	},
	agents: {
		title: "AI agents",
		description:
			"Coding and personal AI agents for your terminal and editor, each with the install command or link from its own docs.",
		path: "/agents",
	},
	libraries: {
		title: "UI component libraries",
		description:
			"Explore component libraries in live, visual galleries. Open each component to preview it, save it, and visit its source.",
		path: "/libraries",
	},
	news: {
		title: "AI developer news",
		description:
			"AI developer news shared by the Update Night community, newest first.",
		path: "/news",
		feeds: NEWS_FEEDS,
	},
} satisfies Record<string, ListMetadataInput>;

export const homeMetadata = singlePageMetadata(HOME_PAGE);
export const toolsListMetadata = listPageMetadata(LIST_PAGES.tools);
export const skillsListMetadata = listPageMetadata(LIST_PAGES.skills);
export const mcpListMetadata = listPageMetadata(LIST_PAGES.mcp);
export const librariesListMetadata = listPageMetadata(LIST_PAGES.libraries);

/** Metadata of the news page; a page past the last one is not indexed. */
export async function newsListMetadata(
	{ searchParams }: ListPageProps,
	itemsOnPage?: ItemsOnPage
): Promise<Metadata> {
	const params = searchParams ? await searchParams : {};
	const empty =
		!isListVariant(params) &&
		(await isPastLastPage(listPageNumber(params), itemsOnPage));
	return buildListMetadata({ ...LIST_PAGES.news, empty }, params);
}

export const publishersListMetadata = singlePageMetadata({
	title: "Publishers",
	description:
		"Companies and organizations behind the AI tools, agent skills and MCP servers in the Update Night catalog.",
	path: "/publishers",
});

/** What a publisher page shows: its entries, and its stories by page. */
export interface PublisherPageCounts {
	entries: number;
	/** The page of stories shown, from 1. */
	page?: number;
	/** How many pages of stories there are. */
	pages?: number;
	stories?: number;
}

function publisherFallbackDescription(
	name: string,
	entries: number,
	stories: number
): string {
	if (entries === 0 && stories > 0) {
		return `News stories from ${name} on ${SITE_NAME}, newest first.`;
	}
	if (stories > 0) {
		return `Tools, agent skills and MCP servers by ${name}, and its news stories, on ${SITE_NAME}.`;
	}
	return `Tools, agent skills and MCP servers by ${name} on ${SITE_NAME}.`;
}

/**
 * Metadata of a publisher page. A publisher with no published entries and
 * no stories is a thin page, so it stays out of the index until it has
 * some. Page 2 and later of its stories point the canonical at themselves,
 * like the news list, and a page past the last one is not indexed.
 */
export function publisherMetadata(
	publisher: { description?: string; name: string; slug: string },
	{ entries, page = 1, pages = 1, stories = 0 }: PublisherPageCounts
): Metadata {
	const description =
		publisher.description?.trim() ||
		publisherFallbackDescription(publisher.name, entries, stories);
	const slug = encodeURIComponent(publisher.slug);
	const base = `/publishers/${slug}`;
	const empty = entries === 0 && stories === 0;
	// Its own share card (app/og/publisher), on every page of its stories.
	const card = {
		image: `/og/publisher/${slug}`,
		imageAlt: `${publisher.name} on ${SITE_NAME}`,
		type: "profile",
	} as const;
	if (page > 1) {
		return buildMetadata({
			...card,
			title: `${publisher.name} (page ${page})`,
			description,
			path: `${base}?page=${page}`,
			noindex: empty || page > pages,
		});
	}
	return buildMetadata({
		...card,
		title: publisher.name,
		description,
		path: base,
		noindex: empty,
	});
}

/** Indexable static pages with their own title, description and canonical. */
export const STATIC_PAGES = {
	directory: {
		title: "Tools, skills, MCP servers and components",
		description:
			"Discover developer tools, agent skills, MCP servers, and component libraries with live previews.",
		path: "/directory",
	},
	pricing: {
		title: "Pricing",
		description: PRICING_DESCRIPTION,
		path: "/pricing",
	},
	advertise: {
		title: "Advertise",
		description:
			"Sponsor Update Night and get in front of builders choosing their next tool.",
		path: "/advertise",
	},
	brandKit: {
		title: "Brand kit",
		description:
			"Download the Update Night logo, app icons, colours, type and wallpapers for press, reviews and videos.",
		path: "/brand",
	},
	terms: {
		title: "Terms of Service",
		description:
			"The terms for using Update Night: accounts, your content, acceptable use, paid plans and refunds, and the law that applies.",
		path: "/terms",
	},
	privacy: {
		title: "Privacy Policy",
		description:
			"What personal data Update Night collects, why, who processes it, how long we keep it, cookies, and your rights under the PDPA.",
		path: "/privacy",
	},
} satisfies Record<string, BuildMetadataInput>;

export const directoryMetadata = buildMetadata(STATIC_PAGES.directory);

/** The list page whose title and description each directory type takes. */
const DIRECTORY_TYPE_PAGES: Record<string, ListMetadataInput> = {
	tools: LIST_PAGES.tools,
	agents: LIST_PAGES.agents,
	skills: LIST_PAGES.skills,
	mcp: LIST_PAGES.mcp,
	components: LIST_PAGES.libraries,
};

/**
 * Metadata of the one directory page. Each type keeps the title and
 * description of the list page it replaced, with its own canonical
 * (/directory?type=tools), so the redirected list pages keep their place in
 * search. A category or search view repeats a type view and is not indexed,
 * and neither is the list of every component: each component has a page.
 * Nor is a page past the last one of a type.
 */
export async function directoryPageMetadata(
	{ searchParams }: ListPageProps,
	itemsOnPage?: ItemsOnPage
): Promise<Metadata> {
	const params = searchParams ? await searchParams : {};
	const first = (value: SearchParams[string]) =>
		Array.isArray(value) ? value[0] : value;
	const typeId = first(params.type);
	const typePage = typeId ? DIRECTORY_TYPE_PAGES[typeId] : undefined;
	const type = typePage ? typeId : undefined;
	const page = listPageNumber(params);
	const variant = Boolean(
		first(params.q) ||
			first(params.category) ||
			first(params.sort) ||
			(type === "components" && first(params.view) === "all")
	);
	const query = new URLSearchParams();
	if (type) {
		query.set("type", type);
	}
	if (!variant && page > 1) {
		query.set("page", String(page));
	}
	const search = query.toString();
	const canonical = search ? `/directory?${search}` : "/directory";
	const base = typePage ?? STATIC_PAGES.directory;
	const metadata = buildMetadata({
		...base,
		title: page > 1 && !variant ? `${base.title} (page ${page})` : base.title,
		path: "/directory",
		noindex: variant || (await isPastLastPage(page, itemsOnPage)),
	});
	return {
		...metadata,
		alternates: { ...metadata.alternates, canonical },
		openGraph: { ...metadata.openGraph, url: canonical },
	};
}
export const pricingMetadata = buildMetadata(STATIC_PAGES.pricing);
export const advertiseMetadata = buildMetadata(STATIC_PAGES.advertise);

export const brandKitMetadata = buildMetadata(STATIC_PAGES.brandKit);
export const termsMetadata = buildMetadata(STATIC_PAGES.terms);
export const privacyMetadata = buildMetadata(STATIC_PAGES.privacy);

/**
 * Forms, sign in and the chat app: useful to visitors, empty for search
 * engines. They keep a canonical and a title but are never indexed.
 */
export function utilityPageMetadata(
	title: string,
	path: string,
	description?: string
): Metadata {
	return buildMetadata({ title, description, path, noindex: true });
}
