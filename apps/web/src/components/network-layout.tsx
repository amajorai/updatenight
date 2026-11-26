"use client";

import { cn } from "@updatenight/ui/lib/utils";
import {
	Compass,
	FlagTriangleRight,
	FolderKanban,
	LayoutGrid,
	UsersRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const navigation = [
	{ href: "/", label: "Explore", icon: Compass, section: "explore" },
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

export type NetworkSection = (typeof navigation)[number]["section"];

export function NetworkSidebar({ active }: { active: NetworkSection }) {
	return (
		<div className="sticky top-5">
			<nav aria-label="Builder network" className="space-y-1">
				{navigation.map(({ href, icon: Icon, label, section }) => (
					<Link
						aria-current={active === section ? "page" : undefined}
						className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${active === section ? "bg-foreground/7 font-semibold text-foreground" : "text-foreground/55 hover:bg-foreground/5 hover:text-foreground"}`}
						href={href}
						key={href}
					>
						<Icon className="size-4" strokeWidth={1.8} />
						{label}
					</Link>
				))}
			</nav>

			<Link
				className="mt-5 flex items-center gap-2 px-3 text-foreground/45 text-xs transition-colors hover:text-foreground"
				href="/directory"
			>
				<LayoutGrid className="size-3.5" />
				AI tools directory
			</Link>
		</div>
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
				"mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-5 px-4 pt-6 pb-12 sm:px-6 lg:grid-cols-[180px_minmax(0,1fr)] lg:gap-6",
				rightRail
					? "xl:grid-cols-[190px_minmax(0,1fr)_270px]"
					: "xl:grid-cols-[190px_minmax(0,1fr)]"
			)}
		>
			<aside className="hidden lg:block">
				<NetworkSidebar active={currentSection} />
			</aside>
			<div className="min-w-0">{children}</div>
			{rightRail && (
				<aside className="hidden xl:block">
					<div className="sticky top-5 space-y-4">{rightRail}</div>
				</aside>
			)}
		</div>
	);
}
