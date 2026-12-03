import type { Metadata } from "next";
import {
	type BuildMetadataInput,
	buildListMetadata,
	buildMetadata,
	type ListMetadataInput,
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

export const TOOLS_FEED = "/tools/feed.xml";
export const NEWS_FEEDS = {
	rss: "/news/feed.xml",
	atom: "/news/atom.xml",
	json: "/news/feed.json",
} as const;

export const HOME_PAGE = {
	title: "AI news and build updates from people making software",
	description:
		"The day's AI news next to build updates from people making software. Find tools, meet builders and join the next challenge.",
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

export const homeMetadata = listPageMetadata(HOME_PAGE);
export const toolsListMetadata = listPageMetadata(LIST_PAGES.tools);
export const skillsListMetadata = listPageMetadata(LIST_PAGES.skills);
export const mcpListMetadata = listPageMetadata(LIST_PAGES.mcp);
export const librariesListMetadata = listPageMetadata(LIST_PAGES.libraries);
export const newsListMetadata = listPageMetadata(LIST_PAGES.news);

export const publishersListMetadata = listPageMetadata({
	title: "Publishers",
	description:
		"Companies and organizations behind the AI tools, agent skills and MCP servers in the Update Night catalog.",
	path: "/publishers",
});

/**
 * Metadata of a publisher page. A publisher without published entries is a
 * thin page, so it stays out of the index until it has some.
 */
export function publisherMetadata(
	publisher: { description?: string; name: string; slug: string },
	entryCount: number
): Metadata {
	const description =
		publisher.description?.trim() ||
		`Tools, agent skills and MCP servers by ${publisher.name} on ${SITE_NAME}.`;
	return buildMetadata({
		title: publisher.name,
		description,
		path: `/publishers/${encodeURIComponent(publisher.slug)}`,
		type: "profile",
		noindex: entryCount === 0,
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
		description:
			"The catalog is always free. Pro unlocks unlimited semantic search, personal library, and more from $0.27/day.",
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
		path: "/brand-kit",
	},
} satisfies Record<string, BuildMetadataInput>;

export const directoryMetadata = buildMetadata(STATIC_PAGES.directory);

/** The list page whose title and description each directory type takes. */
const DIRECTORY_TYPE_PAGES: Record<string, ListMetadataInput> = {
	tools: LIST_PAGES.tools,
	skills: LIST_PAGES.skills,
	mcp: LIST_PAGES.mcp,
	components: LIST_PAGES.libraries,
};

/**
 * Metadata of the one directory page. Each type keeps the title and
 * description of the list page it replaced, with its own canonical
 * (/directory?type=tools), so the redirected list pages keep their place in
 * search. A category or search view repeats a type view and is not indexed.
 */
export async function directoryPageMetadata({
	searchParams,
}: ListPageProps): Promise<Metadata> {
	const params = searchParams ? await searchParams : {};
	const first = (value: SearchParams[string]) =>
		Array.isArray(value) ? value[0] : value;
	const typeId = first(params.type);
	const typePage = typeId ? DIRECTORY_TYPE_PAGES[typeId] : undefined;
	const type = typePage ? typeId : undefined;
	const page = Number(first(params.page)) || 1;
	const variant = Boolean(first(params.q) || first(params.category));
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
		noindex: variant,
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
