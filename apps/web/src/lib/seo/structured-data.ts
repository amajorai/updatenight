import { absoluteUrl, breadcrumbJsonLd } from "../json-ld";
import { SITE_URL } from "../site";
import { SITE_NAME } from "./metadata";

/**
 * schema.org builders for the site level and list pages. Every field comes
 * from data the site really has: no ratings, counts or dates are made up.
 */

const CONTEXT = "https://schema.org";

/** Site logo, a square PNG under public/. */
export const SITE_LOGO = "/web-app-manifest-512x512.png";

export function organizationJsonLd() {
	return {
		"@context": CONTEXT,
		"@type": "Organization",
		"@id": `${SITE_URL}/#organization`,
		name: SITE_NAME,
		url: SITE_URL,
		logo: absoluteUrl(SITE_LOGO),
	};
}

/** WebSite with a SearchAction, which enables the sitelinks search box. */
export function websiteJsonLd() {
	return {
		"@context": CONTEXT,
		"@type": "WebSite",
		"@id": `${SITE_URL}/#website`,
		name: SITE_NAME,
		url: SITE_URL,
		publisher: { "@id": `${SITE_URL}/#organization` },
		potentialAction: {
			"@type": "SearchAction",
			target: {
				"@type": "EntryPoint",
				urlTemplate: `${SITE_URL}/search?q={search_term_string}`,
			},
			"query-input": "required name=search_term_string",
		},
	};
}

export interface ListItemInput {
	name: string;
	/** Site path of the item's own page. */
	path: string;
}

/** ItemList of the entries on the first page of a list. */
export function itemListJsonLd(input: {
	items: ListItemInput[];
	name: string;
	path: string;
}) {
	return {
		"@context": CONTEXT,
		"@type": "ItemList",
		name: input.name,
		url: absoluteUrl(input.path),
		numberOfItems: input.items.length,
		itemListElement: input.items.map((item, index) => ({
			"@type": "ListItem",
			position: index + 1,
			name: item.name,
			url: absoluteUrl(item.path),
		})),
	};
}

/** How many entries of a list the ItemList names. */
export const LIST_JSON_LD_LIMIT = 24;

export const CATALOG_LISTS = {
	tool: {
		name: "Tools",
		path: "/tools",
		listPath: "/directory?type=tools",
		api: "kind=tool",
	},
	skill: {
		name: "Agent skills",
		path: "/skills",
		listPath: "/directory?type=skills",
		api: "kind=skill",
	},
	mcp: {
		name: "MCP servers",
		path: "/mcp",
		listPath: "/directory?type=mcp",
		api: "kind=mcp",
	},
	library: {
		name: "UI component libraries",
		path: "/libraries",
		listPath: "/directory?type=components",
		api: "kind=component-library",
	},
} as const;

export type ListJsonLdKind = keyof typeof CATALOG_LISTS;

export interface ListNameSlug {
	name: string;
	slug: string;
}

/** Site path of an entry page in a list. */
export function listItemPath(kind: ListJsonLdKind, slug: string): string {
	return `${CATALOG_LISTS[kind].path}/${encodeURIComponent(slug)}`;
}

/** ItemList data of the newest published entries of one kind. */
export function catalogListJsonLd(
	kind: ListJsonLdKind,
	entries: ListNameSlug[]
) {
	const list = CATALOG_LISTS[kind];
	const items: ListItemInput[] = entries
		.slice(0, LIST_JSON_LD_LIMIT)
		.map((entry) => ({
			name: entry.name,
			path: listItemPath(kind, entry.slug),
		}));
	return itemListJsonLd({ name: list.name, path: list.listPath, items });
}

const PROTOCOL = /^https?:\/\//;

/** Absolute URL of a website field that may lack its protocol. */
export function websiteUrl(website: string | null | undefined) {
	const value = website?.trim();
	if (!value) {
		return;
	}
	return PROTOCOL.test(value) ? value : `https://${value}`;
}

/** Organization and breadcrumb structured data of a publisher page. */
export function publisherJsonLd(publisher: {
	description?: string;
	logo?: string;
	name: string;
	slug: string;
	website?: string;
}) {
	const path = `/publishers/${encodeURIComponent(publisher.slug)}`;
	const website = websiteUrl(publisher.website);
	return [
		{
			"@context": CONTEXT,
			"@type": "Organization",
			name: publisher.name,
			url: absoluteUrl(path),
			description: publisher.description || undefined,
			logo:
				publisher.logo && PROTOCOL.test(publisher.logo)
					? publisher.logo
					: undefined,
			sameAs: website ? [website] : undefined,
		},
		breadcrumbJsonLd([
			{ name: "Home", path: "/" },
			{ name: "Publishers", path: "/publishers" },
			{ name: publisher.name, path },
		]),
	];
}
