"use client";

import {
	Compass,
	FlagTriangleRight,
	FolderKanban,
	User,
	UsersRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ElementType } from "react";
import { useEffect, useState } from "react";

import { authClient } from "@/src/lib/auth-client";
import UserMenu from "./user-menu";

const leftItems = [
	{ href: "/", label: "Explore", icon: Compass, exact: true },
	{ href: "/projects", label: "Projects", icon: FolderKanban, exact: false },
] as const;

const rightItems = [
	{ href: "/talent", label: "People", icon: UsersRound },
	{ href: "/events", label: "Challenges", icon: FlagTriangleRight },
] as const;

function NavLink({
	href,
	label,
	icon: Icon,
	exact,
}: {
	href: string;
	label: string;
	icon: ElementType;
	exact?: boolean;
}) {
	const pathname = usePathname();
	const isPeoplePage = href === "/talent" && pathname.startsWith("/people/");
	const isActive =
		isPeoplePage || (exact ? pathname === href : pathname.startsWith(href));

	return (
		<Link
			aria-label={label}
			className={`flex flex-1 flex-col items-center justify-center gap-1 py-2 transition-colors ${isActive ? "text-foreground" : "text-foreground/40"}`}
			href={href}
		>
			<Icon className="h-5 w-5" />
			<span className="font-medium text-[10px]">{label}</span>
		</Link>
	);
}

export default function BottomNav() {
	const { data: session } = authClient.useSession();
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	return (
		<nav
			aria-label="Mobile navigation"
			className="flex w-full shrink-0 border-border/70 border-t bg-background/95 sm:hidden"
			style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
		>
			{leftItems.map(({ href, label, icon, exact }) => (
				<NavLink
					exact={exact}
					href={href}
					icon={icon}
					key={href}
					label={label}
				/>
			))}
			{mounted && session ? (
				<UserMenu variant="nav" />
			) : (
				<Link
					aria-label="Sign in"
					className="flex flex-1 flex-col items-center justify-center gap-1 py-2 text-foreground/40 transition-colors hover:text-foreground"
					href="/login"
				>
					<User className="h-5 w-5" />
					<span className="font-medium text-[10px]">Sign in</span>
				</Link>
			)}
			{rightItems.map(({ href, label, icon }) => (
				<NavLink href={href} icon={icon} key={href} label={label} />
			))}
		</nav>
	);
}
