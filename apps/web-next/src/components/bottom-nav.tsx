"use client";

import {
	BookMarked,
	LayoutGrid,
	MessageCircle,
	Newspaper,
	User,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ElementType } from "react";

import { authClient } from "@/src/lib/auth-client";
import UserMenu from "./user-menu";

const leftItems = [
	{ href: "/tools", label: "Directory", icon: LayoutGrid },
	{ href: "/news", label: "News", icon: Newspaper },
] as const;

const rightItems = [
	{ href: "/library", label: "Library", icon: BookMarked },
	{ href: "/ai", label: "AI Chat", icon: MessageCircle },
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
	const isActive = exact ? pathname === href : pathname.startsWith(href);

	return (
		<Link
			aria-label={label}
			className={`flex flex-1 items-center justify-center py-4 transition-colors ${isActive ? "text-foreground" : "text-foreground/40"}`}
			href={href}
		>
			<Icon className="h-5 w-5" />
		</Link>
	);
}

export default function BottomNav() {
	const { data: session } = authClient.useSession();

	return (
		<nav
			className="flex w-full shrink-0 sm:hidden"
			style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
		>
			{leftItems.map(({ href, label, icon }) => (
				<NavLink href={href} icon={icon} key={href} label={label} />
			))}
			{session ? (
				<UserMenu variant="nav" />
			) : (
				<Link
					aria-label="Sign in"
					className="flex flex-1 items-center justify-center py-4 text-foreground/40 transition-colors hover:text-foreground"
					href="/login"
				>
					<User className="h-5 w-5" />
				</Link>
			)}
			{rightItems.map(({ href, label, icon }) => (
				<NavLink href={href} icon={icon} key={href} label={label} />
			))}
		</nav>
	);
}
