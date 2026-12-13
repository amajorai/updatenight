"use client";

import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import {
	Building2,
	Ellipsis,
	LayoutDashboard,
	type LucideIcon,
	Newspaper,
	Rows3,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAdminMailEnabled } from "@/src/lib/admin-mail/use-admin-mail-enabled";
import { isActive } from "@/src/lib/nav";

interface AdminLink {
	/** Shown only while the server can serve it (see visibleGroups). */
	feature?: "mail";
	href: string;
	label: string;
}

interface AdminGroup {
	label: string | null;
	links: AdminLink[];
}

const adminGroups: AdminGroup[] = [
	{
		label: null,
		links: [
			{ label: "Overview", href: "/admin/" },
			{ label: "Stats", href: "/admin/stats" },
		],
	},
	{
		label: "Content",
		links: [
			{ label: "Entries", href: "/admin/entries" },
			{ label: "News", href: "/admin/news" },
			{ label: "Scrape", href: "/admin/scrape" },
			{ label: "Newsletter", href: "/admin/newsletter" },
		],
	},
	{
		label: "Publishers",
		links: [
			{ label: "Publishers", href: "/admin/brands" },
			{ label: "Claims", href: "/admin/brand-claims" },
			{
				label: "Sponsorships",
				href: "/admin/sponsorships",
			},
			{ label: "Outreach", href: "/admin/outreach" },
		],
	},
	{
		label: "Deals",
		links: [
			{ label: "Campaigns", href: "/admin/campaigns" },
			{ label: "Deals", href: "/admin/deals" },
			{
				label: "Merchant contacts",
				href: "/admin/merchant-contacts",
			},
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
		],
	},
	{
		label: "Team",
		links: [{ label: "Mail addresses", href: "/admin/mail", feature: "mail" }],
	},
];

// The groups with the links this server can serve; a group left empty goes.
function visibleGroups(mailEnabled: boolean): AdminGroup[] {
	return adminGroups
		.map((group) => ({
			...group,
			links: group.links.filter(
				(link) => link.feature !== "mail" || mailEnabled
			),
		}))
		.filter((group) => group.links.length > 0);
}

function isAdminActive(pathname: string, href: string): boolean {
	// The dashboard only lights up on itself, not on every admin page.
	return href === "/admin/"
		? pathname === "/admin" || pathname === "/admin/"
		: isActive(pathname, href);
}

export default function AdminSidebar() {
	const pathname = usePathname();
	const inAdmin = pathname.startsWith("/admin");
	const mailEnabled = useAdminMailEnabled(inAdmin);

	if (!inAdmin) {
		return null;
	}

	// Kinde's main nav: large plain words, no icons; quiet group names.
	return (
		<aside className="hidden w-64 shrink-0 flex-col overflow-y-auto px-3 pt-18 pb-5 md:flex">
			<nav aria-label="Admin" className="flex flex-col gap-4">
				{visibleGroups(mailEnabled).map((group) => (
					<div className="flex flex-col" key={group.label ?? "overview"}>
						{group.label && (
							<span className="px-3 pb-1 text-[13px] text-foreground/45">
								{group.label}
							</span>
						)}
						{group.links.map(({ label, href }) => (
							<Link
								aria-current={
									isAdminActive(pathname, href) ? "page" : undefined
								}
								className="flex h-10 items-center rounded-xl px-3 text-[19px] text-foreground tracking-[-0.01em] outline-none transition-colors hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-foreground/[0.06] aria-[current=page]:font-medium"
								href={href}
								key={href}
							>
								{label}
							</Link>
						))}
					</div>
				))}
			</nav>
			<Link
				className="mt-auto flex h-10 shrink-0 items-center rounded-xl px-3 text-[17px] text-foreground/55 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				href="/"
			>
				Back to Update Night
			</Link>
		</aside>
	);
}

// Phones (under md, where the sidebar is hidden): a tab bar fixed to the foot
// of the screen. Four tabs for the sections used most, and More for the rest.
const ADMIN_TABS: { href: string; label: string; icon: LucideIcon }[] = [
	{ label: "Overview", href: "/admin/", icon: LayoutDashboard },
	{ label: "Entries", href: "/admin/entries", icon: Rows3 },
	{ label: "News", href: "/admin/news", icon: Newspaper },
	{ label: "Publishers", href: "/admin/brands", icon: Building2 },
];

const TAB_HREFS = new Set(ADMIN_TABS.map((tab) => tab.href));

// Every section that is not a tab, in its sidebar group.
function moreGroups(mailEnabled: boolean) {
	return visibleGroups(mailEnabled)
		.map((group) => ({
			label: group.label ?? "Admin",
			links: group.links.filter((link) => !TAB_HREFS.has(link.href)),
		}))
		.filter((group) => group.links.length > 0);
}

const tabClass =
	"flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-foreground/45 outline-none transition-colors duration-150 [-webkit-tap-highlight-color:transparent] hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:text-foreground data-[active=true]:text-foreground";

function AdminMoreSheet({ pathname }: { pathname: string }) {
	const [open, setOpen] = useState(false);
	const groups = moreGroups(useAdminMailEnabled(true));
	const links = groups.flatMap((group) => group.links);

	// A link of the sheet closes it once it has gone to its page.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the page changes, whatever it is
	useEffect(() => {
		setOpen(false);
	}, [pathname]);

	return (
		<>
			<button
				aria-expanded={open}
				aria-haspopup="dialog"
				className={tabClass}
				data-active={
					open || links.some((link) => isAdminActive(pathname, link.href))
				}
				onClick={() => setOpen(true)}
				type="button"
			>
				<Ellipsis aria-hidden="true" className="size-5" />
				<span className="max-w-full truncate font-medium text-[10px]">
					More
				</span>
			</button>
			<Credenza onOpenChange={setOpen} open={open}>
				<CredenzaContent side="bottom">
					<CredenzaHeader className="px-6 pt-6 pb-3">
						<CredenzaTitle className="text-[19px]">Admin</CredenzaTitle>
						<CredenzaDescription>
							Every other admin section.
						</CredenzaDescription>
					</CredenzaHeader>
					<nav
						aria-label="More admin sections"
						className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-5 max-sm:-mx-3 max-sm:overflow-visible max-sm:p-0"
					>
						{groups.map((group) => (
							<section className="pt-4 first:pt-0" key={group.label}>
								<h3 className="px-3 pb-1 text-[13px] text-foreground/45">
									{group.label}
								</h3>
								{group.links.map(({ label, href }) => (
									<Link
										aria-current={
											isAdminActive(pathname, href) ? "page" : undefined
										}
										className="flex min-h-12 items-center rounded-2xl px-3 py-2.5 text-[17px] text-foreground tracking-[-0.01em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring active:bg-foreground/[0.06] aria-[current=page]:bg-foreground/[0.06] aria-[current=page]:font-semibold"
										href={href}
										key={href}
									>
										{label}
									</Link>
								))}
							</section>
						))}
						<Link
							className="mt-4 flex min-h-12 items-center rounded-2xl px-3 py-2.5 text-[17px] text-foreground/55 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
							href="/"
						>
							Back to Update Night
						</Link>
					</nav>
				</CredenzaContent>
			</Credenza>
		</>
	);
}

export function AdminMobileNav() {
	const pathname = usePathname() ?? "/admin";

	return (
		<nav
			aria-label="Admin sections"
			className="fixed inset-x-0 bottom-0 z-40 border-foreground/[0.08] border-t bg-background/95 backdrop-blur md:hidden"
			style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
		>
			<div className="mx-auto grid max-w-xl grid-cols-5 gap-1 px-2 pt-1.5 pb-1.5">
				{ADMIN_TABS.map(({ label, href, icon: Icon }) => (
					<Link
						aria-current={isAdminActive(pathname, href) ? "page" : undefined}
						className={tabClass}
						href={href}
						key={href}
					>
						<Icon aria-hidden="true" className="size-5" />
						<span className="max-w-full truncate font-medium text-[10px]">
							{label}
						</span>
					</Link>
				))}
				<AdminMoreSheet pathname={pathname} />
			</div>
		</nav>
	);
}
