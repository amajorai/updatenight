"use client";

import { cn } from "@updatenight/ui/lib/utils";
import {
	FlagTriangleRight,
	FolderKanban,
	LayoutGrid,
	UsersRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { pillClass } from "@/src/components/gallery/gallery-classes";

// The home feed is reached from the logo, so it has no tab here.
const navigation = [
	{
		href: "/projects",
		label: "Projects",
		icon: FolderKanban,
		section: "projects",
	},
	{ href: "/talent", label: "People", icon: UsersRound, section: "talent" },
	{
		href: "/events",
		label: "Challenges",
		icon: FlagTriangleRight,
		section: "events",
	},
] as const;

/** A tab of the side menu, or "home" for the feed, which has no tab. */
export type NetworkSection = (typeof navigation)[number]["section"] | "home";

// The same pill as the header nav: quiet text, the current one in the frame.
const sideLinkClass =
	"flex h-10 items-center gap-3 rounded-full px-4 text-[14px] text-foreground/55 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-frame aria-[current=page]:font-medium aria-[current=page]:text-foreground";

export function NetworkSidebar({ active }: { active: NetworkSection }) {
	return (
		<div className="sticky top-5">
			<nav aria-label="Builder network" className="space-y-1">
				{navigation.map(({ href, icon: Icon, label, section }) => (
					<Link
						aria-current={active === section ? "page" : undefined}
						className={sideLinkClass}
						href={href}
						key={href}
					>
						<Icon aria-hidden="true" className="size-4" strokeWidth={1.8} />
						{label}
					</Link>
				))}
			</nav>

			<Link
				className="mt-5 flex items-center gap-2 px-4 text-[13px] text-foreground/45 transition-colors hover:text-foreground"
				href="/directory"
			>
				<LayoutGrid aria-hidden="true" className="size-3.5" />
				AI tools directory
			</Link>
		</div>
	);
}

/** On a phone the sidebar is hidden, so the sections sit in a row of pills. */
function NetworkPills({ active }: { active: NetworkSection }) {
	return (
		<nav
			aria-label="Builder network"
			className="-mx-4 mb-6 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:hidden"
		>
			{navigation.map(({ href, label, section }) => (
				<Link
					aria-current={active === section ? "page" : undefined}
					className={pillClass(active === section)}
					href={href}
					key={href}
				>
					{label}
				</Link>
			))}
		</nav>
	);
}

export function NetworkLayout({
	active,
	children,
	rightRail,
}: {
	active: NetworkSection;
	children: ReactNode;
	rightRail?: ReactNode;
}) {
	const pathname = usePathname();
	const currentSection = pathname.startsWith("/people/") ? "talent" : active;

	return (
		<div
			className={cn(
				"mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-5 px-4 pt-6 pb-16 sm:px-6 sm:pt-8 lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-8",
				rightRail
					? "xl:grid-cols-[200px_minmax(0,1fr)_300px]"
					: "xl:grid-cols-[200px_minmax(0,1fr)]"
			)}
		>
			<aside className="hidden lg:block">
				<NetworkSidebar active={currentSection} />
			</aside>
			<div className="min-w-0">
				<NetworkPills active={currentSection} />
				{children}
			</div>
			{rightRail && (
				<aside className="hidden xl:block">
					<div className="sticky top-5 space-y-4">{rightRail}</div>
				</aside>
			)}
		</div>
	);
}
