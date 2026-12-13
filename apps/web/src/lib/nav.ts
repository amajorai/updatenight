import {
	footerColumns,
	isActive,
	type NavItem,
} from "@updatenight/ui/lib/site-nav";
import { DOCS_URL } from "@/src/lib/site";

export * from "@updatenight/ui/lib/site-nav";

export const FOOTER_COLUMNS = footerColumns(DOCS_URL);

/**
 * The token usage leaderboard. Only in the rail and the Browse sheet while
 * somebody is on it (src/lib/usage-server.ts), after the community sections.
 */
export const LEADERBOARD_NAV: NavItem = {
	label: "Leaderboard",
	href: "/leaderboard",
	description: "Who builds with the most tokens",
};

<<<<<<< HEAD
=======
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

>>>>>>> 0a07be3e
/**
 * The pages that are one small form and nothing else: sign in, sign up, the
 * password pages and the device code. They have no rail, no tab bar and no
 * footer; the logo over the form is the way back to the site.
 */
const BARE_PAGES = [
	"/login",
	"/signup",
	"/forgot-password",
	"/reset-password",
	"/device",
] as const;

export function isBarePage(pathname: string | null | undefined): boolean {
	return BARE_PAGES.some((page) => isActive(pathname, page));
}
