"use client";

import {
	ArrowLeftIcon,
	BadgeCheckIcon,
	BoxIcon,
	BuildingIcon,
	ContactIcon,
	GiftIcon,
	InboxIcon,
	LayoutGridIcon,
	type LucideIcon,
	MegaphoneIcon,
	NewspaperIcon,
	RadarIcon,
	TagIcon,
	TicketPercentIcon,
	TrophyIcon,
	UsersIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { isActive } from "@/src/lib/nav";

interface AdminLink {
	href: string;
	icon: LucideIcon;
	label: string;
}

const adminGroups: { label: string | null; links: AdminLink[] }[] = [
	{
		label: null,
		links: [{ label: "Overview", href: "/admin/", icon: LayoutGridIcon }],
	},
	{
		label: "Content",
		links: [
			{ label: "Entries", href: "/admin/entries", icon: BoxIcon },
			{ label: "News", href: "/admin/news", icon: NewspaperIcon },
			{ label: "Scrape", href: "/admin/scrape", icon: RadarIcon },
		],
	},
	{
		label: "Publishers",
		links: [
			{ label: "Publishers", href: "/admin/brands", icon: BuildingIcon },
			{ label: "Claims", href: "/admin/brand-claims", icon: BadgeCheckIcon },
			{
				label: "Sponsorships",
				href: "/admin/sponsorships",
				icon: MegaphoneIcon,
			},
		],
	},
	{
		label: "Deals",
		links: [
			{ label: "Campaigns", href: "/admin/campaigns", icon: TicketPercentIcon },
			{ label: "Deals", href: "/admin/deals", icon: TagIcon },
			{
				label: "Merchant contacts",
				href: "/admin/merchant-contacts",
				icon: ContactIcon,
			},
		],
	},
	{
		label: "Community",
		links: [
			{ label: "Challenges", href: "/admin/events", icon: TrophyIcon },
			{ label: "Requests", href: "/admin/requests", icon: InboxIcon },
			{ label: "Users", href: "/admin/users", icon: UsersIcon },
			{ label: "Referrals", href: "/admin/referrals", icon: GiftIcon },
		],
	},
];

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
		<aside className="hidden w-64 shrink-0 flex-col overflow-y-auto px-3 pt-3 pb-5 md:flex">
			<nav aria-label="Admin" className="flex flex-col gap-5">
				{adminGroups.map((group) => (
					<div className="flex flex-col gap-px" key={group.label ?? "overview"}>
						{group.label && (
							<span className="px-3 pb-1.5 text-[14px] text-foreground/50">
								{group.label}
							</span>
						)}
						{group.links.map(({ label, href, icon: Icon }) => (
							<Link
								aria-current={
									isAdminActive(pathname, href) ? "page" : undefined
								}
								className="flex h-10 items-center gap-3.5 rounded-xl px-3 text-[16px] text-foreground outline-none transition-colors hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-foreground/[0.06] aria-[current=page]:font-medium"
								href={href}
								key={href}
							>
								<Icon
									aria-hidden
									className="size-5 shrink-0"
									strokeWidth={1.5}
								/>
								{label}
							</Link>
						))}
					</div>
				))}
			</nav>
			<Link
				className="mt-auto flex h-10 shrink-0 items-center gap-3.5 rounded-xl px-3 text-[16px] text-foreground/60 outline-none transition-colors hover:bg-foreground/[0.04] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				href="/"
			>
				<ArrowLeftIcon
					aria-hidden
					className="size-5 shrink-0"
					strokeWidth={1.5}
				/>
				Back to Update Night
			</Link>
		</aside>
	);
}

// Phones: the sidebar is hidden, so admin pages get a horizontal, scrollable
// tab strip with every admin section instead.
export function AdminMobileNav() {
	const pathname = usePathname();
	const links = adminGroups.flatMap((group) => group.links);
	const navRef = useRef<HTMLElement>(null);

	// Bring the current section's tab into view; later tabs start off-screen.
	// biome-ignore lint/correctness/useExhaustiveDependencies: re-centre on every page change.
	useEffect(() => {
		const nav = navRef.current;
		const active = nav?.querySelector<HTMLElement>("[aria-current=page]");
		if (!(nav && active)) {
			return;
		}
		const navBox = nav.getBoundingClientRect();
		const tabBox = active.getBoundingClientRect();
		nav.scrollLeft +=
			tabBox.left - navBox.left - (navBox.width - tabBox.width) / 2;
	}, [pathname]);

	return (
		<nav
			aria-label="Admin sections"
			className="-mx-4 mb-6 flex shrink-0 gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:hidden"
			ref={navRef}
		>
			{links.map(({ label, href }) => (
				<Link
					aria-current={isAdminActive(pathname, href) ? "page" : undefined}
					className="shrink-0 rounded-full bg-foreground/[0.05] px-3.5 py-1.5 font-medium text-foreground/65 text-sm outline-none transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-foreground aria-[current=page]:text-background"
					href={href}
					key={href}
				>
					{label}
				</Link>
			))}
		</nav>
	);
}
