// Navigation config shared by the web app and the docs site: the rail, the
// mobile bottom nav, the Browse sheet and the footer. The hub (catalog and
// news) comes first everywhere; the community pages are grouped under one
// "Community" entry.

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

/** The newsletter and its archive. In the footer only while it is public. */
export const NEWSLETTER_NAV: NavItem = {
	label: "Newsletter",
	href: "/newsletter",
};

// The home feed is the logo, so it has no item here.
export const COMMUNITY_NAV: readonly NavItem[] = [
	{ label: "Projects", href: "/projects" },
	{ label: "Launches", href: "/launches" },
	{ label: "People", href: "/talent", match: ["/map", "/people"] },
	{ label: "Stacks", href: "/stacks" },
	{ label: "Challenges", href: "/events" },
	{ label: "Jobs", href: "/jobs" },
];

export interface FooterColumn {
	items: readonly (NavItem & { external?: boolean })[];
	title: string;
}

/**
 * The footer's link lists. `docsHref` is where the docs site lives; `ads`
 * shows the Advertise link, off while the advertising plans are switched off.
 */
export function footerColumns(
	docsHref: string,
	{
		ads = false,
		newsletter = false,
	}: { ads?: boolean; newsletter?: boolean } = {}
): readonly FooterColumn[] {
	return [
		{
			title: "Catalog",
			items: [
				...PRIMARY_NAV,
				PUBLISHERS_NAV,
				DEALS_NAV,
				{ label: "Security incidents", href: "/security" },
				{ label: "AI chat", href: "/ai" },
			],
		},
		{
			title: "Company",
			items: [
				{ label: "Pricing", href: "/pricing" },
				...(newsletter ? [NEWSLETTER_NAV] : []),
				...(ads ? [{ label: "Advertise", href: "/advertise" }] : []),
				{ label: "Brand kit", href: "/brand" },
				{ label: "Docs", href: docsHref },
				{
					label: "Telegram",
					href: "https://t.me/updatenight?ref=updatenight",
					external: true,
				},
			],
		},
		{ title: "Community", items: COMMUNITY_NAV },
	];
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

/*
 * The shell's class strings, shared by the web app and the docs site so the
 * rail, the tab bar and the footer look the same in both. Tailwind finds them
 * here through the @source lines of each app's stylesheet.
 */

/**
 * One line of the rail, set like the titan.tf rail: a 48px box with the icon
 * in its middle, then the word in full ink on a 48px row. The word only shows
 * in the open rail (`rail-label`). The row's shape (`rail-row`,
 * apps/web/src/styles/rail.css) is a circle around the icon at rest and a
 * pill around the row when open: 60% on hover, full on the current page,
 * which is heavier too.
 *
 * A window under 860px tall (most laptops) gets 44px rows, so the whole list
 * and its action fit and nothing is cut off.
 *
 * The word is 18px semibold where titan.tf has 19px bold. Geist's small
 * letters are about 7% taller than Hanken Grotesk's and its bold is wider and
 * darker, so the same numbers filled the row and read as cramped. At 18px
 * the letters are the height of titan.tf's and the row keeps its air.
 */
export const RAIL_ITEM =
	"rail-row h-11 shrink-0 cursor-pointer [@media(min-height:860px)]:h-12 text-[18px] text-foreground leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-[current=page]:font-semibold";

/** The 48px box that holds a rail line's icon. */
export const RAIL_ICON_BOX =
	"grid w-12 shrink-0 place-items-center self-stretch";

/** A rail icon: 24px, the ink at 85%, full ink on the current page. */
export function railIconClass(active: boolean): string {
	return active ? "size-6 text-foreground" : "size-6 text-foreground/85";
}

/** A rail icon's stroke: 1.8, and 2.4 on the current page. */
export function railIconStroke(active: boolean): number {
	return active ? 2.4 : 1.8;
}

/**
 * A second action under the main one, quieter, in the frame colour. In the
 * 216px rail the marks in front (its first span) are left out, so the words
 * fit and are not cut off.
 */
export const RAIL_SECONDARY =
	"mt-2 flex h-11 w-full max-w-[220px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-frame px-3 font-medium text-[15px] text-foreground outline-none [&>span:first-child]:hidden min-[1400px]:[&>span:first-child]:flex transition-colors duration-150 hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The rail's list: one even column of lines, 2px apart, with no runs and no
 * wider gaps between them. When the window is too short for it, the list
 * scrolls by itself, with no bar, and its edges fade where rows go on past
 * them (the site's scroll fade, lib/scroll-fade.ts). It never scrolls
 * sideways: the words of the closed rail wait past its right edge.
 */
export const RAIL_LIST =
	"rail-list flex min-h-0 flex-col items-stretch gap-0.5 overflow-y-auto overflow-x-hidden pt-2 [scrollbar-width:none]";

/**
 * The rail's main action (Post, Sign in): an ink circle with its icon at
 * rest, which opens into a pill with its word. As wide as its word needs, not
 * as wide as the rail: a full-width bar marked the column's right edge and
 * boxed the list in.
 */
export const RAIL_ACTION =
	"flex h-12 w-fit max-w-full items-center overflow-hidden rounded-full bg-foreground font-semibold text-[17px] text-background outline-none transition-opacity duration-150 hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/**
 * The rail's place in the page: a column as wide as the rail is right now,
 * closed or open (`rail-room`, apps/web/src/styles/rail.css), sticky at the
 * left edge of the window from 1024px. The rail itself (RAIL_PANEL) fills it.
 * When it opens, the page beside it gives way, so it never covers the page.
 */
export const RAIL_ASIDE =
	"rail-room sticky top-0 z-40 hidden h-[var(--rail-height,100svh)] self-start lg:block";

/**
 * The rail: icons at rest, and its words while the pointer or the keyboard is
 * in it (`rail`, apps/web/src/styles/rail.css). From 1700px it stands 40px in
 * from the edge, as on titan.tf, so it does not hug the glass of a big screen.
 * In a window of 940px or taller, the logo mark starts on the line
 * every page starts on (PAGE_TOP, 56px); in a shorter one it keeps 32px, so
 * the list has the room.
 */
export const RAIL_PANEL =
	"rail absolute inset-0 flex flex-col items-stretch pt-6 pb-6 [@media(min-height:940px)]:pt-12";

/**
 * The foot of the rail, where the account sits at the bottom edge. It takes
 * the same room as the logo at the top, so the list between them is in the
 * middle of the window.
 */
export const RAIL_FOOT =
	"flex min-h-12 w-full shrink-0 flex-col justify-end [@media(min-height:940px)]:min-h-[4.5rem]";

/**
 * The logo at the top of the rail: the mark in a 48px box over the column of
 * icons, with the name beside it in the open rail.
 */
export const RAIL_LOGO =
	"flex h-12 w-fit max-w-full shrink-0 items-center rounded-full outline-none transition-colors hover:bg-frame focus-visible:ring-2 focus-visible:ring-ring";

/** A tab of the phone bar. */
export const TAB_ITEM =
	"flex cursor-pointer flex-col items-center gap-1 rounded-xl py-1 text-foreground/75 outline-none transition-colors duration-150 [-webkit-tap-highlight-color:transparent] hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:text-foreground data-[active=true]:text-foreground";

/** The raised round Home button of the phone bar. */
export const TAB_HOME =
	"absolute top-0 left-1/2 flex size-14 -translate-x-1/2 -translate-y-1/3 items-center justify-center rounded-full bg-foreground text-background shadow-[0_10px_30px_-8px_rgb(0_0_0/0.45)] outline-none transition-transform duration-150 [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-95";

/** A link of the footer's lists. */
export const FOOTER_LINK =
	"rounded-sm outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** The page width of the app's content and footer. */
export const PAGE_FRAME = "mx-auto w-full max-w-6xl px-4 sm:px-8";

/**
 * The room above the first thing on a page: 32px on a phone, 56px from
 * 1024px up. Every page of the site starts on this one line, so no page
 * hugs the top of the window. Use it on the outer box of a page, with the
 * frame; never a top padding of its own.
 */
export const PAGE_TOP = "pt-8 lg:pt-14";

/**
 * The frame of a page that is one small form (sign in, sign up, password,
 * device code): it takes all the height the page has left and holds the form
 * in the middle of it. Those pages have no footer under them.
 */
export const CENTERED_PAGE_FRAME = `${PAGE_FRAME} flex min-h-full flex-1 items-center justify-center py-6`;
