"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActive } from "@/src/lib/nav";

const adminGroups = [
	{
		label: null,
		links: [{ label: "Dashboard", href: "/admin/" }],
	},
	{
		label: "Content",
		links: [
			{ label: "Entries", href: "/admin/entries" },
			{ label: "News", href: "/admin/news" },
			{ label: "Scrape", href: "/admin/scrape" },
		],
	},
	{
		label: "Publishers",
		links: [
			{ label: "Publishers", href: "/admin/brands" },
			{ label: "Claims", href: "/admin/brand-claims" },
			{ label: "Sponsorships", href: "/admin/sponsorships" },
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
			{ label: "Requests", href: "/admin/requests" },
			{ label: "Users", href: "/admin/users" },
			{ label: "Referrals", href: "/admin/referrals" },
		],
	},
] as const;

function isAdminActive(pathname: string, href: string): boolean {
	// The dashboard only lights up on itself, not on every admin page.
	return href === "/admin/"
		? pathname === "/admin" || pathname === "/admin/"
		: isActive(pathname, href);
}

export default function AdminSidebar() {
	const pathname = usePathname();

	if (!pathname.startsWith("/admin")) {
		return null;
	}

	return (
		<aside className="hidden w-44 shrink-0 flex-col gap-5 overflow-y-auto py-2 pr-1 sm:flex">
			{adminGroups.map((group) => (
				<div className="flex flex-col gap-0.5" key={group.label ?? "overview"}>
					{group.label && (
						<span className="px-3 pb-1 font-medium text-[10px] text-foreground/30 uppercase tracking-wider">
							{group.label}
						</span>
					)}
					{group.links.map(({ label, href }) => (
						<Link
							aria-current={isAdminActive(pathname, href) ? "page" : undefined}
							className="rounded-lg px-3 py-1.5 font-medium text-foreground/55 text-sm outline-none transition-colors hover:bg-foreground/5 hover:text-foreground/80 focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-foreground/5 aria-[current=page]:text-foreground"
							href={href}
							key={href}
						>
							{label}
						</Link>
					))}
				</div>
			))}
		</aside>
	);
}

// Phones: the sidebar is hidden, so admin pages get a horizontal, scrollable
// tab strip with every admin section instead.
export function AdminMobileNav() {
	const pathname = usePathname();
	const links: { label: string; href: string }[] = adminGroups.flatMap(
		(group) => [...group.links] as { label: string; href: string }[]
	);

	return (
		<nav
			aria-label="Admin sections"
			className="-mx-4 mb-4 flex gap-1 overflow-x-auto border-border/60 border-b px-4 pb-2 sm:hidden"
		>
			{links.map(({ label, href }) => (
				<Link
					aria-current={isAdminActive(pathname, href) ? "page" : undefined}
					className="shrink-0 rounded-full px-3 py-1.5 font-medium text-foreground/55 text-sm outline-none transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-foreground/10 aria-[current=page]:text-foreground"
					href={href}
					key={href}
				>
					{label}
				</Link>
			))}
		</nav>
	);
}
