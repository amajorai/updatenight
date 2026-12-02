"use client";

import { Bookmark, LayoutGrid, Newspaper, Search, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ElementType } from "react";
import { useEffect, useState } from "react";

import { authClient } from "@/src/lib/auth-client";
import {
	DIRECTORY_NAV,
	isActive,
	isItemActive,
	SAVED_HREF,
	SIGN_IN_HREF,
} from "@/src/lib/nav";
import { openSearch } from "@/src/lib/search-events";

const itemClass =
	"flex flex-1 flex-col items-center justify-center gap-1 py-2 text-foreground/45 outline-none transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-[current=page]:text-foreground data-[active=true]:text-foreground";

function NavLink({
	href,
	label,
	icon: Icon,
	active,
}: {
	href: string;
	label: string;
	icon: ElementType;
	active: boolean;
}) {
	return (
		<Link
			aria-current={active ? "page" : undefined}
			className={itemClass}
			href={href}
		>
			<Icon aria-hidden="true" className="h-5 w-5" />
			<span className="font-medium text-[10px]">{label}</span>
		</Link>
	);
}

export default function BottomNav() {
	const { data: session } = authClient.useSession();
	const pathname = usePathname() ?? "/";
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	if (pathname.startsWith("/admin")) {
		return null;
	}

	const signedIn = mounted && Boolean(session);

	return (
		<nav
			aria-label="Mobile navigation"
			className="flex w-full shrink-0 border-border/70 border-t bg-background/95 sm:hidden"
			style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
		>
			<NavLink
				active={isItemActive(pathname, DIRECTORY_NAV)}
				href={DIRECTORY_NAV.href}
				icon={LayoutGrid}
				label="Directory"
			/>
			<button
				className={itemClass}
				data-active={isActive(pathname, "/search")}
				onClick={openSearch}
				type="button"
			>
				<Search aria-hidden="true" className="h-5 w-5" />
				<span className="font-medium text-[10px]">Search</span>
			</button>
			<NavLink
				active={isActive(pathname, "/news")}
				href="/news"
				icon={Newspaper}
				label="News"
			/>
			{signedIn ? (
				<NavLink
					active={isActive(pathname, SAVED_HREF)}
					href={SAVED_HREF}
					icon={Bookmark}
					label="Saved"
				/>
			) : (
				<NavLink
					active={isActive(pathname, SIGN_IN_HREF)}
					href={SIGN_IN_HREF}
					icon={User}
					label="Sign in"
				/>
			)}
		</nav>
	);
}
