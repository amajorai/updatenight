import {
	Building2,
	LayoutDashboard,
	type LucideIcon,
	Newspaper,
	Rows3,
} from "lucide-react";
import { isActive } from "./nav";

/**
 * The admin's sections. The desktop sidebar lists them all in their groups;
 * on phones the bar at the foot has four of them as tabs and More holds the
 * rest.
 */

/** Sections that exist only once the server has their settings. */
export type AdminFeature = "mail" | "socials";

export interface AdminLink {
	/** Shown only while the server can serve it (see visibleAdminGroups). */
	feature?: AdminFeature;
	href: string;
	label: string;
}

export interface AdminGroup {
	label: string | null;
	links: readonly AdminLink[];
}

export interface AdminTab {
	href: string;
	icon: LucideIcon;
	label: string;
}

export const ADMIN_HOME = "/admin";

const QUERY_OR_HASH = /[?#]/;

export const ADMIN_GROUPS: readonly AdminGroup[] = [
	{
		label: null,
		links: [
			{ label: "Overview", href: ADMIN_HOME },
			{ label: "Stats", href: "/admin/stats" },
			{ label: "Domain rating", href: "/admin/domain-rating" },
		],
	},
	{
		label: "Content",
		links: [
			{ label: "Entries", href: "/admin/entries" },
			{ label: "News", href: "/admin/news" },
			{ label: "Scrape", href: "/admin/scrape" },
			{ label: "Newsletter", href: "/admin/newsletter" },
			{ label: "Socials", href: "/admin/socials", feature: "socials" },
		],
	},
	{
		label: "Publishers",
		links: [
			{ label: "Publishers", href: "/admin/brands" },
			{ label: "Claims", href: "/admin/brand-claims" },
			{ label: "Sponsorships", href: "/admin/sponsorships" },
			{ label: "Outreach", href: "/admin/outreach" },
		],
	},
	{
		label: "Deals",
		links: [
			{ label: "Campaigns", href: "/admin/campaigns" },
			{ label: "Deals", href: "/admin/deals" },
			{ label: "Merchant contacts", href: "/admin/merchant-contacts" },
		],
	},
	{
		label: "Community",
		links: [
			{ label: "Challenges", href: "/admin/events" },
			{ label: "Reports", href: "/admin/reports" },
			{ label: "Requests", href: "/admin/requests" },
			{ label: "Users", href: "/admin/users" },
			{ label: "Referrals", href: "/admin/referrals" },
			{ label: "Insights", href: "/admin/insights" },
		],
	},
	{
		label: "Team",
		links: [{ label: "Mail addresses", href: "/admin/mail", feature: "mail" }],
	},
];

/** Overview: the round button raised over the middle of the phone bar. */
export const ADMIN_HOME_TAB: AdminTab = {
	label: "Overview",
	href: ADMIN_HOME,
	icon: LayoutDashboard,
};

/** The phone bar's other tabs, two on each side of Overview, More last. */
export const ADMIN_TABS: readonly AdminTab[] = [
	{ label: "Entries", href: "/admin/entries", icon: Rows3 },
	{ label: "News", href: "/admin/news", icon: Newspaper },
	{ label: "Publishers", href: "/admin/brands", icon: Building2 },
];

/** The groups with the links this server can serve; a group left empty goes. */
export function visibleAdminGroups(
	mailEnabled: boolean,
	socialsEnabled = false
): AdminGroup[] {
	const on: Record<AdminFeature, boolean> = {
		mail: mailEnabled,
		socials: socialsEnabled,
	};
	return ADMIN_GROUPS.map((group) => ({
		...group,
		links: group.links.filter((link) => !link.feature || on[link.feature]),
	})).filter((group) => group.links.length > 0);
}

const TAB_HREFS = new Set(
	[ADMIN_HOME_TAB, ...ADMIN_TABS].map((tab) => tab.href)
);

/** The More drawer: every visible section that is not a tab, in its group. */
export function adminMoreGroups(
	mailEnabled: boolean,
	socialsEnabled = false
): { label: string; links: readonly AdminLink[] }[] {
	return visibleAdminGroups(mailEnabled, socialsEnabled)
		.map((group) => ({
			label: group.label ?? "Admin",
			links: group.links.filter((link) => !TAB_HREFS.has(link.href)),
		}))
		.filter((group) => group.links.length > 0);
}

/** Whether a section is the current page. Overview lights only on itself. */
export function isAdminActive(
	pathname: string | null | undefined,
	href: string
): boolean {
	if (href === ADMIN_HOME) {
		const path = (pathname ?? "").split(QUERY_OR_HASH)[0];
		return path === ADMIN_HOME || path === `${ADMIN_HOME}/`;
	}
	return isActive(pathname, href);
}
