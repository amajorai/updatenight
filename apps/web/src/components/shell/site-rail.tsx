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
	Search,
	Trophy,
	User,
	Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type MouseEvent, type ReactNode, useEffect, useRef } from "react";
import { AgentOnboardingButton } from "@/src/components/agent-onboarding/agent-onboarding-button";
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

/** The picture of each section, by its address: the rail's icons until 8 Dec. */
const ICONS: Record<string, LucideIcon> = {
	[HOME_HREF]: House,
	"/directory": LayoutGrid,
	"/news": Newspaper,
	"/projects": FolderKanban,
	"/talent": Users,
	"/events": Trophy,
	"/search": Search,
	[SAVED_HREF]: Bookmark,
	"/profile": User,
	"/cart": Layers,
};

/**
 * One line of the rail: the icon and the word, large. The current page is
 * bold on a pill in the frame colour, its icon drawn thicker.
 */
const RAIL_ITEM =
	"flex h-12 w-fit max-w-full shrink-0 cursor-pointer items-center gap-5 rounded-full pr-6 pl-3.5 text-[20px] text-foreground/60 tracking-[-0.015em] outline-none transition-colors duration-150 hover:bg-frame hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-frame aria-[current=page]:font-semibold aria-[current=page]:text-foreground";

/** A second action under the main one, quieter, in the frame colour. */
const RAIL_SECONDARY =
	"mt-2 flex h-11 w-full max-w-[220px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-frame px-3 font-medium text-[15px] text-foreground outline-none transition-colors duration-150 hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring";

const RAIL_ACTION =
	"flex h-12 w-full max-w-[220px] items-center justify-center rounded-full bg-foreground px-6 font-semibold text-[17px] text-background outline-none transition-opacity duration-150 hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function RailIcon({ active, href }: { active: boolean; href: string }) {
	const Icon = ICONS[href] ?? LayoutGrid;
	return (
		<Icon
			aria-hidden="true"
			className="size-6 shrink-0"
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
		>
			<RailIcon active={active} href={item.href} />
			<span className="truncate">{item.label}</span>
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
			<span className="shrink-0 rounded-full bg-foreground px-2 py-0.5 font-semibold text-[12px] text-background leading-4">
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
 * The left rail of the site: a small logo at the top, then in the middle of
 * the rail every section as its icon and one large word, and the main action
 * right under them, and the account at the foot. It shows from
 * 1024px; under that the tab bar takes over. It lives inside the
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
	const searching = isActive(pathname, "/search");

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
			className="sticky top-0 hidden h-[var(--rail-height,100svh)] w-[216px] shrink-0 flex-col items-stretch self-start px-3 pt-3 pb-4 lg:flex xl:w-[275px] xl:px-4"
			data-site-rail=""
			ref={rail}
		>
			<Link
				aria-label="Update Night home"
				// The titan.tf rail's proportions: a mark of about two thirds of a
				// 48px row, its left edge on the words' left edge.
				className="ml-2 flex size-12 shrink-0 items-center justify-center rounded-full outline-none transition-colors hover:bg-frame focus-visible:ring-2 focus-visible:ring-ring"
				href={HOME_HREF}
			>
				{/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
				{/* biome-ignore lint/correctness/useImageSize: SVG logo scales via CSS */}
				<img alt="" className="size-8 invert dark:invert-0" src="/logo.svg" />
			</Link>

			{/* The list and its action sit in the middle of the rail as one
			    group. A short window scrolls the group, not the logo or the
			    account. */}
			<div className="flex min-h-0 w-full flex-1 flex-col items-stretch overflow-y-auto [scrollbar-width:none]">
				<nav
					aria-label="Main navigation"
					className="mt-auto flex flex-col items-stretch gap-0.5 pt-2"
				>
					<RailLink item={HOME_NAV} pathname={pathname} />
					{[...PRIMARY_NAV, ...COMMUNITY_NAV].map((item) => (
						<RailLink item={item} key={item.href} pathname={pathname} />
					))}
					<button
						aria-current={searching ? "page" : undefined}
						className={RAIL_ITEM}
						onClick={openSearch}
						type="button"
					>
						<RailIcon active={searching} href="/search" />
						Search
					</button>
					{signedIn && (
						<>
							<RailLink item={SAVED_NAV} pathname={pathname} />
							<RailLink item={PROFILE_NAV} pathname={pathname} />
						</>
					)}
					<StackLink pathname={pathname} />
				</nav>
				<div className="mb-auto px-1 pt-4 pb-2">
					{signedIn ? (
						<Link className={RAIL_ACTION} href={COMPOSE_HREF} onClick={compose}>
							Post
						</Link>
					) : (
						<Link className={RAIL_ACTION} href={SIGN_IN_HREF}>
							Sign in
						</Link>
					)}
					<AgentOnboardingButton
						className={RAIL_SECONDARY}
						logos="ring-frame group-hover/onboard:ring-frame-hover"
					/>
				</div>
			</div>

			<div className="w-full shrink-0 pt-3">
				{viewer && <AccountMenu user={viewer} variant="chip" />}
				{signedIn && !viewer && (
					// The room of the account chip while the session loads.
					<div aria-hidden="true" className="flex items-center gap-3 p-2">
						<Skeleton className="size-10 shrink-0 rounded-full" />
						<Skeleton className="h-4 w-24 rounded-full" />
					</div>
				)}
			</div>
		</aside>
	);
}
