"use client";

import {
	Bookmark,
	Home,
	LayoutGrid,
	Newspaper,
	Search,
	User,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ElementType } from "react";
import { useEffect, useState } from "react";

import { authClient } from "@/src/lib/auth-client";
import {
	DIRECTORY_NAV,
	HOME_HREF,
	isActive,
	isItemActive,
	SAVED_HREF,
	SIGN_IN_HREF,
} from "@/src/lib/nav";
import { openSearch } from "@/src/lib/search-events";

const itemClass =
	"flex flex-col items-center gap-1 rounded-xl py-1 text-foreground/45 outline-none transition-colors duration-150 [-webkit-tap-highlight-color:transparent] hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:text-foreground data-[active=true]:text-foreground";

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
			<Icon aria-hidden="true" className="size-5" />
			<span className="font-medium text-[10px]">{label}</span>
		</Link>
	);
}

/**
 * The phone tab bar, after the one on jiaweing.com: two items on each side
 * and a round Home button raised over the middle. It floats over the page,
 * which fades out under it, so it needs no line on top.
 */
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
	const home = isActive(pathname, HOME_HREF);

	return (
		<nav
			aria-label="Mobile navigation"
			className="pointer-events-none absolute inset-x-0 bottom-0 z-40 sm:hidden"
		>
			<div
				aria-hidden="true"
				className="absolute inset-x-0 -top-8 bottom-0 bg-[linear-gradient(to_top,var(--background)_62%,transparent)]"
			/>
			<div
				className="pointer-events-auto relative grid grid-cols-5 items-center px-4 pt-3"
				style={{ paddingBottom: "max(14px, env(safe-area-inset-bottom))" }}
			>
				<NavLink
					active={isItemActive(pathname, DIRECTORY_NAV)}
					href={DIRECTORY_NAV.href}
					icon={LayoutGrid}
					label="Directory"
				/>
				<NavLink
					active={isActive(pathname, "/news")}
					href="/news"
					icon={Newspaper}
					label="News"
				/>

				{/* Room for the raised Home button. */}
				<div aria-hidden="true" />

				<button
					className={itemClass}
					data-active={isActive(pathname, "/search")}
					onClick={openSearch}
					type="button"
				>
					<Search aria-hidden="true" className="size-5" />
					<span className="font-medium text-[10px]">Search</span>
				</button>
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

				<Link
					aria-current={home ? "page" : undefined}
					aria-label="Home"
					className="absolute top-0 left-1/2 flex size-14 -translate-x-1/2 -translate-y-1/3 items-center justify-center rounded-full bg-foreground text-background shadow-[0_10px_30px_-8px_rgb(0_0_0/0.45)] outline-none transition-transform duration-150 [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-95"
					href={HOME_HREF}
				>
					<Home aria-hidden="true" className="size-6" />
				</Link>
			</div>
		</nav>
	);
}
