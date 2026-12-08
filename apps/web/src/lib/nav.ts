// Navigation config shared by the header, the mobile bottom nav, the Browse
// sheet and the footer. The hub (catalog and news) comes first everywhere;
// the community pages are grouped under one "Community" entry.

// Where the logo points: the home feed at `/`, which has no tab of its own.
export const HOME_HREF = "/";

export const SAVED_HREF = "/library";
export const SIGN_IN_HREF = "/login";

export interface NavItem {
	/** Short description shown in the Browse sheet. */
	description?: string;
	href: string;
	label: string;
	/** Extra route prefixes that also light this item up. */
	match?: readonly string[];
}

/**
 * Tools, skills, MCP servers and components are one directory with a type
 * filter, so the nav has one item for all of them. Their entry pages still
 * live under the old prefixes and light it up too.
 */
export const DIRECTORY_NAV: NavItem = {
	label: "Directory",
	href: "/directory",
	description: "Tools, skills, MCP servers and components",
	match: ["/tools", "/skills", "/mcp", "/libraries"],
};

export const PRIMARY_NAV: readonly NavItem[] = [
	DIRECTORY_NAV,
	{ label: "News", href: "/news", description: "AI developer news" },
];

export const PUBLISHERS_NAV: NavItem = {
	label: "Publishers",
	href: "/publishers",
	description: "Companies and makers",
};

/** Seasonal software and shop deals. In the footer next to the catalog. */
export const DEALS_NAV: NavItem = {
	label: "Deals",
	href: "/deals",
	description: "Software and shop deals",
};

// The home feed is the logo, so it has no item here.
export const COMMUNITY_NAV: readonly NavItem[] = [
	{ label: "Projects", href: "/projects" },
	{ label: "People", href: "/talent", match: ["/people"] },
	{ label: "Challenges", href: "/events" },
];

export interface FooterColumn {
	items: readonly (NavItem & { external?: boolean })[];
	title: string;
}

/** The newsletter and its archive. In the footer only while the newsletter is public. */
export const NEWSLETTER_NAV: NavItem = {
	label: "Newsletter",
	href: "/newsletter",
};

const FOOTER_COLUMNS: readonly FooterColumn[] = [
	{
		title: "Catalog",
		items: [
			...PRIMARY_NAV,
			PUBLISHERS_NAV,
			DEALS_NAV,
			{ label: "AI chat", href: "/ai" },
		],
	},
	{
		title: "Company",
		items: [
			{ label: "Pricing", href: "/pricing" },
			NEWSLETTER_NAV,
			{ label: "Advertise", href: "/advertise" },
			{ label: "Brand kit", href: "/brand" },
			{
				label: "Telegram",
				href: "https://t.me/updatenight?ref=updatenight",
				external: true,
			},
		],
	},
	{ title: "Community", items: COMMUNITY_NAV },
];

/**
 * The link lists of the footer. `newsletter` is the public newsletter
 * switch (src/lib/newsletter-public.ts): while it is off the Newsletter
 * link is left out, because its page is not served.
 */
export function footerColumns({
	newsletter,
}: {
	newsletter: boolean;
}): readonly FooterColumn[] {
	if (newsletter) {
		return FOOTER_COLUMNS;
	}
	return FOOTER_COLUMNS.map((column) => ({
		...column,
		items: column.items.filter((item) => item !== NEWSLETTER_NAV),
	}));
}

const QUERY_OR_HASH = /[?#]/;

function matchesPrefix(pathname: string, prefix: string): boolean {
	if (prefix === "/") {
		return pathname === "/";
	}
	const base = prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
	return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * True when `href` (or one of the item's extra prefixes) is the current
 * section. Prefix matching on whole segments, so `/tools/foo` lights Tools
 * but `/toolsy` does not; `/` only matches itself.
 */
export function isActive(
	pathname: string | null | undefined,
	href: string,
	match: readonly string[] = []
): boolean {
	if (!pathname) {
		return false;
	}
	const path = pathname.split(QUERY_OR_HASH)[0] || "/";
	return [href, ...match].some((prefix) => matchesPrefix(path, prefix));
}

export function isItemActive(
	pathname: string | null | undefined,
	item: NavItem
): boolean {
	return isActive(pathname, item.href, item.match);
}

/** True when any of the given items is the current section. */
export function isAnyActive(
	pathname: string | null | undefined,
	items: readonly NavItem[]
): boolean {
	return items.some((item) => isItemActive(pathname, item));
}
