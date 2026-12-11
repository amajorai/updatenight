import { footerColumns, type NavItem } from "@updatenight/ui/lib/site-nav";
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
