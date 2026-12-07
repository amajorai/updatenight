"use client";

import { Skeleton } from "@updatenight/ui/components/skeleton";
import {
	Bookmark,
	FolderKanban,
	House,
	Layers,
	LayoutGrid,
	type LucideIcon,
	Newspaper,
	PenLine,
	Search,
	Trophy,
	User,
	Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type MouseEvent, type ReactNode, useEffect, useRef } from "react";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";
import { AccountMenu } from "@/src/components/user-menu";
import { COMPOSE_HREF, requestCompose } from "@/src/lib/compose-events";
import {
	COMMUNITY_NAV,
	HOME_HREF,
	isActive,
	isItemActive,
	type NavItem,
	PRIMARY_NAV,
	SAVED_HREF,
	SIGN_IN_HREF,
} from "@/src/lib/nav";
import { openSearch } from "@/src/lib/search-events";
import { useViewer } from "@/src/lib/use-viewer";

const HOME_NAV: NavItem = { label: "Home", href: HOME_HREF };
const SAVED_NAV: NavItem = { label: "Saved", href: SAVED_HREF };
const PROFILE_NAV: NavItem = {
	label: "Profile",
	href: "/profile",
	match: ["/portfolio"],
};

/** The picture of each section, by its address. */
const ICONS: Record<string, LucideIcon> = {
	[HOME_HREF]: House,
	"/directory": LayoutGrid,
	"/news": Newspaper,
	"/projects": FolderKanban,
	"/talent": Users,
	"/events": Trophy,
	[SAVED_HREF]: Bookmark,
	"/profile": User,
	"/cart": Layers,
};

/**
 * One line of the rail: the icon and the word, as on X. Under 1280px only
 * the icon shows and the word is read out to screen readers. The current
 * page is bold on a pill in the frame colour, its icon drawn thicker.
 */
const RAIL_ITEM =
	"group/item relative flex size-12 shrink-0 cursor-pointer items-center justify-center gap-4 rounded-full text-[19px] text-foreground/70 tracking-[-0.01em] outline-none transition-colors duration-150 hover:bg-frame hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-frame aria-[current=page]:font-semibold aria-[current=page]:text-foreground xl:h-12 xl:w-fit xl:max-w-full xl:justify-start xl:pr-6 xl:pl-3";

const RAIL_ACTION =
	"flex size-12 items-center justify-center gap-2 rounded-full bg-foreground font-semibold text-[17px] text-background outline-none transition-opacity duration-150 hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background xl:h-12 xl:w-full xl:max-w-[220px] xl:px-6";

function RailIcon({ href, active }: { href: string; active: boolean }) {
	const Icon = ICONS[href] ?? LayoutGrid;
	return (
		<Icon
			aria-hidden="true"
			className="size-[26px] shrink-0"
			strokeWidth={active ? 2.4 : 1.75}
		/>
	);
}

function RailLink({
	children,
	item,
	pathname,
}: {
	children?: ReactNode;
	item: NavItem;
	pathname: string;
}) {
	const active = isItemActive(pathname, item);
	return (
		<Link
			aria-current={active ? "page" : undefined}
			className={RAIL_ITEM}
			href={item.href}
			title={item.label}
		>
			<RailIcon active={active} href={item.href} />
			<span className="sr-only xl:not-sr-only">{item.label}</span>
			{children}
		</Link>
	);
}

/** The stack only gets a line once it holds something, with how many. */
function StackLink({ pathname }: { pathname: string }) {
	const { items } = useCatalogCart();
	if (items.length === 0) {
		return null;
	}
	return (
		<RailLink item={{ label: "Stack", href: "/cart" }} pathname={pathname}>
			<span className="absolute top-1 right-0.5 rounded-full bg-foreground px-1.5 font-semibold text-[11px] text-background leading-4 xl:static xl:px-2 xl:py-0.5 xl:text-[12px]">
				<span className="sr-only">, </span>
				{items.length > 99 ? "99+" : items.length}
				<span className="sr-only">
					{items.length === 1 ? " item" : " items"}
				</span>
			</span>
		</RailLink>
	);
}

/**
 * The left rail of the site, as on X: the logo, every section as an icon
 * and a word, the main action, and the account at the foot. From 640px to
 * 1279px it folds to icons only; under 640px the tab bar takes over. It lives inside the
 * scrolling area and sticks to its top, so it never leaves with the page and
 * the wheel still scrolls the page while the pointer is over it. It takes
 * the height of that area, which is the window less the invite banner.
 */
export function SiteRail({ signedInHint }: { signedInHint: boolean }) {
	const pathname = usePathname() ?? "/";
	const { signedIn, viewer } = useViewer(signedInHint);
	const rail = useRef<HTMLElement>(null);

	useEffect(() => {
		const element = rail.current;
		const area = element?.closest("main");
		if (!(element && area)) {
			return;
		}
		const fit = () => {
			element.style.setProperty("--rail-height", `${area.clientHeight}px`);
		};
		fit();
		const observer = new ResizeObserver(fit);
		observer.observe(area);
		return () => observer.disconnect();
	}, []);

	if (pathname.startsWith("/admin")) {
		return null;
	}

	// On the feed the button puts the cursor in the composer; from any other
	// page the link goes to the feed and the composer takes it there.
	function compose(event: MouseEvent<HTMLAnchorElement>) {
		if (pathname === HOME_HREF) {
			event.preventDefault();
			requestCompose();
		}
	}

	return (
		<aside
			className="sticky top-0 hidden h-[var(--rail-height,100svh)] w-[88px] shrink-0 flex-col items-center self-start px-5 pt-3 pb-4 sm:flex xl:w-[275px] xl:items-stretch xl:px-4"
			data-site-rail=""
			ref={rail}
		>
			<Link
				aria-label="Update Night home"
				className="flex size-12 shrink-0 items-center justify-center rounded-full outline-none transition-colors hover:bg-frame focus-visible:ring-2 focus-visible:ring-ring"
				href={HOME_HREF}
			>
				{/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
				{/* biome-ignore lint/correctness/useImageSize: SVG logo scales via CSS */}
				<img alt="" className="size-8 invert dark:invert-0" src="/logo.svg" />
			</Link>

			{/* A short window scrolls the list, not the logo or the account. */}
			<div className="mt-1 flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto [scrollbar-width:none] xl:items-stretch">
				<nav
					aria-label="Main navigation"
					className="flex flex-col items-center gap-1 xl:items-stretch"
				>
					<RailLink item={HOME_NAV} pathname={pathname} />
					{[...PRIMARY_NAV, ...COMMUNITY_NAV].map((item) => (
						<RailLink item={item} key={item.href} pathname={pathname} />
					))}
					<button
						aria-current={isActive(pathname, "/search") ? "page" : undefined}
						className={RAIL_ITEM}
						onClick={openSearch}
						title="Search"
						type="button"
					>
						<Search
							aria-hidden="true"
							className="size-[26px] shrink-0"
							strokeWidth={1.75}
						/>
						<span className="sr-only xl:not-sr-only">Search</span>
					</button>
					{signedIn && (
						<>
							<RailLink item={SAVED_NAV} pathname={pathname} />
							<RailLink item={PROFILE_NAV} pathname={pathname} />
						</>
					)}
					<StackLink pathname={pathname} />
				</nav>
				<div className="flex justify-center pt-4 pb-2 xl:justify-start">
					{signedIn ? (
						<Link
							aria-label="Post"
							className={RAIL_ACTION}
							href={COMPOSE_HREF}
							onClick={compose}
							title="Post"
						>
							<PenLine aria-hidden="true" className="size-5 xl:hidden" />
							<span className="hidden xl:inline">Post</span>
						</Link>
					) : (
						<Link
							aria-label="Sign in"
							className={RAIL_ACTION}
							href={SIGN_IN_HREF}
							title="Sign in"
						>
							<User aria-hidden="true" className="size-5 xl:hidden" />
							<span className="hidden xl:inline">Sign in</span>
						</Link>
					)}
				</div>
			</div>

			<div className="flex w-full shrink-0 justify-center pt-3 xl:block">
				{viewer && <AccountMenu user={viewer} variant="chip" />}
				{signedIn && !viewer && (
					// The room of the account chip while the session loads.
					<div aria-hidden="true" className="flex items-center gap-3 p-2">
						<Skeleton className="size-10 shrink-0 rounded-full" />
						<Skeleton className="hidden h-4 w-24 rounded-full xl:block" />
					</div>
				)}
				{!signedIn && (
					<p className="hidden px-3 pb-2 text-[14px] text-foreground/50 leading-5 xl:block">
						New here?{" "}
						<Link
							className="font-medium text-foreground outline-none hover:underline focus-visible:underline"
							href="/signup"
						>
							Create an account
						</Link>
					</p>
				)}
			</div>
		</aside>
	);
}
