import type { Metadata } from "next";
import {
	buildListMetadata,
	type ListMetadataInput,
	type SearchParams,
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
	title: "Explore software and meet the people building it",
	description:
		"Discover software projects, follow build updates, find talented builders, and join the next challenge.",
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
