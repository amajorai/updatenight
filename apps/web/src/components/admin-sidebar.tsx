"use client";

import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@updatenight/ui/components/sheet";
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
import { isActive } from "@/src/lib/nav";

interface AdminLink {
	href: string;
	label: string;
}

const adminGroups: { label: string | null; links: AdminLink[] }[] = [
	{
		label: null,
		links: [{ label: "Overview", href: "/admin/" }],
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
			{
				label: "Sponsorships",
				href: "/admin/sponsorships",
			},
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

	// Kinde's main nav: large plain words, no icons; quiet group names.
	return (
		<aside className="hidden w-64 shrink-0 flex-col overflow-y-auto px-3 pt-18 pb-5 md:flex">
			<nav aria-label="Admin" className="flex flex-col gap-4">
				{adminGroups.map((group) => (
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
const MORE_GROUPS = adminGroups
	.map((group) => ({
		label: group.label ?? "Admin",
		links: group.links.filter((link) => !TAB_HREFS.has(link.href)),
	}))
	.filter((group) => group.links.length > 0);

const MORE_LINKS = MORE_GROUPS.flatMap((group) => group.links);

const tabClass =
	"flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-foreground/45 outline-none transition-colors duration-150 [-webkit-tap-highlight-color:transparent] hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:text-foreground data-[active=true]:text-foreground";

function AdminMoreSheet({ pathname }: { pathname: string }) {
	const [open, setOpen] = useState(false);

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
					open || MORE_LINKS.some((link) => isAdminActive(pathname, link.href))
				}
				onClick={() => setOpen(true)}
				type="button"
			>
				<Ellipsis aria-hidden="true" className="size-5" />
				<span className="max-w-full truncate font-medium text-[10px]">
					More
				</span>
			</button>
			<Sheet onOpenChange={setOpen} open={open}>
				<SheetContent
					className="max-h-[85svh] overflow-y-auto rounded-t-3xl data-[side=bottom]:border-t-0"
					side="bottom"
					style={{ paddingBottom: "max(20px, env(safe-area-inset-bottom))" }}
				>
					<SheetHeader className="px-6 pt-6 pb-3">
						<SheetTitle className="text-[19px]">Admin</SheetTitle>
						<SheetDescription>Every other admin section.</SheetDescription>
					</SheetHeader>
					<nav aria-label="More admin sections" className="px-3">
						{MORE_GROUPS.map((group) => (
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
				</SheetContent>
			</Sheet>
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
