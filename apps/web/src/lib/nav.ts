import {
	type FooterColumn,
	footerColumns,
	isActive,
	type NavItem,
} from "@updatenight/ui/lib/site-nav";
import { ADS_ENABLED } from "@/src/lib/ads-flag";
import { DOCS_URL } from "@/src/lib/site";

export * from "@updatenight/ui/lib/site-nav";

export const FOOTER_COLUMNS = footerColumns(DOCS_URL, { ads: ADS_ENABLED });

/**
 * The footer link lists. `newsletter` is the public newsletter switch
 * (src/lib/newsletter-public.ts): while it is off the Newsletter link is left
 * out, because its page is not served.
 */
export function siteFooterColumns({
	newsletter,
}: {
	newsletter: boolean;
}): readonly FooterColumn[] {
	return newsletter
		? footerColumns(DOCS_URL, { ads: ADS_ENABLED, newsletter: true })
		: FOOTER_COLUMNS;
}

/**
 * The token usage leaderboard. Only in the rail and the Browse sheet while
 * somebody is on it (src/lib/usage-server.ts), after the community sections.
 */
export const LEADERBOARD_NAV: NavItem = {
	label: "Leaderboard",
	href: "/leaderboard",
	description: "Who builds with the most tokens",
};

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
