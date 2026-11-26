"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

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
		label: "Community",
		links: [
			{ label: "Challenges", href: "/admin/events" },
			{ label: "Requests", href: "/admin/requests" },
			{ label: "Users", href: "/admin/users" },
		],
	},
] as const;

function isActive(pathname: string, href: string): boolean {
	return pathname === href || (href !== "/admin/" && pathname.startsWith(href));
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
							aria-current={isActive(pathname, href) ? "page" : undefined}
							className="rounded-lg px-3 py-1.5 font-medium text-foreground/40 text-sm transition-colors hover:bg-foreground/5 hover:text-foreground/70 aria-[current=page]:bg-foreground/5 aria-[current=page]:text-foreground/90"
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
