"use client";

import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@updatenight/ui/components/sheet";
import {
	Bookmark,
	ChevronRight,
	House,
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
	HOME_HREF,
	isActive,
	isAnyActive,
	isItemActive,
	PRIMARY_NAV,
	PUBLISHERS_NAV,
	SAVED_HREF,
	SIGN_IN_HREF,
} from "@/src/lib/nav";
import { openSearch } from "@/src/lib/search-events";

const itemClass =
	"flex flex-1 flex-col items-center justify-center gap-1 py-2 text-foreground/45 outline-none transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-[current=page]:text-foreground data-[active=true]:text-foreground";

// Kinds listed in the Browse sheet: the catalog without News (News has its
// own tab) plus Publishers.
const BROWSE_ITEMS = [
	...PRIMARY_NAV.filter((item) => item.href !== "/news"),
	PUBLISHERS_NAV,
];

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

function BrowseSheet({
	pathname,
	active,
}: {
	pathname: string;
	active: boolean;
}) {
	const [open, setOpen] = useState(false);

	// Close the sheet once a link has navigated.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs on route change only
	useEffect(() => {
		setOpen(false);
	}, [pathname]);

	return (
		<>
			<button
				aria-expanded={open}
				aria-haspopup="dialog"
				className={itemClass}
				data-active={active}
				onClick={() => setOpen(true)}
				type="button"
			>
				<LayoutGrid aria-hidden="true" className="h-5 w-5" />
				<span className="font-medium text-[10px]">Browse</span>
			</button>
			<Sheet onOpenChange={setOpen} open={open}>
				<SheetContent className="rounded-t-2xl pb-4" side="bottom">
					<SheetHeader className="pb-2">
						<SheetTitle>Browse</SheetTitle>
						<SheetDescription>
							Tools, skills, MCP servers and components.
						</SheetDescription>
					</SheetHeader>
					<nav aria-label="Browse the catalog" className="flex flex-col px-3">
						{BROWSE_ITEMS.map((item) => (
							<Link
								aria-current={isItemActive(pathname, item) ? "page" : undefined}
								className="flex items-center gap-3 rounded-lg px-3 py-3 outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-foreground/5"
								href={item.href}
								key={item.href}
								onClick={() => setOpen(false)}
							>
								<span className="flex-1">
									<span className="block font-medium text-foreground text-sm">
										{item.label}
									</span>
									{item.description && (
										<span className="block text-muted-foreground text-xs">
											{item.description}
										</span>
									)}
								</span>
								<ChevronRight
									aria-hidden="true"
									className="size-4 text-foreground/30"
								/>
							</Link>
						))}
					</nav>
				</SheetContent>
			</Sheet>
		</>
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
				active={isActive(pathname, HOME_HREF)}
				href={HOME_HREF}
				icon={House}
				label="Home"
			/>
			<BrowseSheet
				active={isAnyActive(pathname, BROWSE_ITEMS)}
				pathname={pathname}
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
