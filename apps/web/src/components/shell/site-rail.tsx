"use client";

import { Skeleton } from "@updatenight/ui/components/skeleton";
import {
	Blocks,
	Bookmark,
	Briefcase,
	ChartColumn,
	Folder,
	House,
	LayoutGrid,
	LogIn,
	type LucideIcon,
	Newspaper,
	Plus,
	Rocket,
	Search,
	Trophy,
	Users,
} from "lucide-react";
import Link from "next/link";
import {
	type CSSProperties,
	type MouseEvent,
	type ReactNode,
	useEffect,
	useRef,
} from "react";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";
import { useHeldPlace } from "@/src/components/shell/held-place";
import { ShortcutHint } from "@/src/components/shortcuts/shortcut-keys";
import { useGoShortcuts } from "@/src/components/shortcuts/use-go-shortcuts";
import {
	StackCountChip,
	stackCountLabel,
} from "@/src/components/stacks/stacks-header";
import { AccountMenu } from "@/src/components/user-menu";
import { visibleNav } from "@/src/lib/community-sections";
import { COMPOSE_HREF, requestCompose } from "@/src/lib/compose-events";
import { placeName } from "@/src/lib/names";
import {
	COMMUNITY_NAV,
	HOME_HREF,
	isActive,
	isBarePage,
	isItemActive,
	LEADERBOARD_NAV,
	type NavItem,
	PRIMARY_NAV,
	RAIL_ACTION,
	RAIL_ASIDE,
	RAIL_FOOT,
	RAIL_ICON_BOX,
	RAIL_ITEM,
	RAIL_LIST,
	RAIL_LOGO,
	RAIL_PANEL,
	railIconClass,
	railIconStroke,
	SAVED_HREF,
	SIGN_IN_HREF,
} from "@/src/lib/nav";
import { useShellPathname } from "@/src/lib/page-under-dialog";
import { openSearch } from "@/src/lib/search-events";
import {
	type ShortcutId,
	shortcutAria,
	shortcutTo,
	withKeys,
} from "@/src/lib/shortcuts/list";
import { STACKS_PATH } from "@/src/lib/stack-redirects";
import { useViewer } from "@/src/lib/use-viewer";

const HOME_NAV: NavItem = { label: "Home", href: HOME_HREF };
const SAVED_NAV: NavItem = { label: placeName("/library"), href: SAVED_HREF };

/** The picture of each section, by its address: the rail's icons until 8 Dec. */
const ICONS: Record<string, LucideIcon> = {
	[HOME_HREF]: House,
	"/directory": LayoutGrid,
	"/news": Newspaper,
	"/projects": Folder,
	"/launches": Rocket,
	"/talent": Users,
	"/stacks": Blocks,
	"/events": Trophy,
	"/jobs": Briefcase,
	[LEADERBOARD_NAV.href]: ChartColumn,
	"/search": Search,
	[SAVED_HREF]: Bookmark,
};

/**
 * A row's place in the column. The words of the open rail come in one after
 * the other by it (`--i`, src/styles/rail.css).
 */
function place(index: number): CSSProperties {
	return { "--i": index } as CSSProperties;
}

/** The action and the account come in with the last rows of the list. */
const LATE = place(8);

/**
 * The keys of a row, after its word while the pointer or the keyboard is on
 * it. They take no room, so that the rail is as wide as its words.
 */
function RailKeys({ id }: { id: ShortcutId | undefined }) {
	return id ? (
		<span className="rail-label absolute inset-y-0 left-full hidden items-center pl-2 group-hover/rail-row:flex group-focus-visible/rail-row:flex">
			<ShortcutHint id={id} />
		</span>
	) : null;
}

/** A row of the rail, with a name for what shows on it. */
const ROW = `group/rail-row ${RAIL_ITEM}`;

/**
 * The icon of a row, as titan.tf draws it: 24px in a 48px box, stroke 1.8 in
 * the ink at 85%, and 2.4 in full ink on the current page. `children` is what
 * the closed rail shows on the icon's corner, such as a count.
 */
function RailIcon({
	active,
	children,
	href,
}: {
	active: boolean;
	children?: ReactNode;
	href: string;
}) {
	const Icon = ICONS[href] ?? LayoutGrid;
	return (
		<span className={`relative ${RAIL_ICON_BOX}`}>
			<Icon
				aria-hidden="true"
				className={railIconClass(active)}
				strokeWidth={railIconStroke(active)}
			/>
			{children}
		</span>
	);
}

function RailLink({
	children,
	index,
	item,
	mark,
	pathname,
}: {
	/** What follows the word in the open rail. */
	children?: ReactNode;
	index: number;
	item: NavItem;
	/** What the closed rail shows on the icon's corner. */
	mark?: ReactNode;
	pathname: string;
}) {
	const active = isItemActive(pathname, item);
	return (
		<Link
			aria-current={active ? "page" : undefined}
			className={ROW}
			href={item.href}
		>
			<RailIcon active={active} href={item.href}>
				{mark}
			</RailIcon>
			<span className="rail-label flex items-center" style={place(index)}>
				{item.label}
				{children}
			</span>
			<RailKeys id={shortcutTo(item.href)} />
		</Link>
	);
}

/**
 * The Stacks row. Once your stack holds something it carries how many, and
 * like every row it stays lit on the pages under it, your stack included.
 */
function StacksLink({
	index,
	item,
	pathname,
}: {
	index: number;
	item: NavItem;
	pathname: string;
}) {
	const { items } = useCatalogCart();
	if (items.length === 0) {
		return <RailLink index={index} item={item} pathname={pathname} />;
	}
	const count = stackCountLabel(items.length);
	return (
		<RailLink
			index={index}
			item={item}
			// The closed rail keeps the count, small, on the icon's corner.
			mark={
				<span
					aria-hidden="true"
					className="rail-closed-only absolute top-1 right-0 min-w-[18px] rounded-full bg-foreground px-1 text-center font-semibold text-[11px] text-background leading-[18px]"
				>
					{count}
				</span>
			}
			pathname={pathname}
		>
			<StackCountChip className="ml-2.5" count={items.length} />
		</RailLink>
	);
}

/**
 * The left rail of the site, hiding itself as the titan.tf rail does. At
 * rest it is a column of icons: the logo, every section, the main action as
 * an ink circle, and the account's picture at the foot. With the pointer or
 * the keyboard in it, it opens and each icon gets its word, and the page
 * beside it gives way (src/styles/rail.css). It shows from 1024px; under
 * that the tab bar takes over. It lives inside the scrolling area and sticks
 * to its top, so it never leaves with the page and the wheel still scrolls
 * the page while the pointer is over it. It takes the height of that area,
 * which is the window less the invite banner.
 */
export function SiteRail({
	communityOpen = [],
	leaderboardOpen = false,
	signedInHint,
}: {
	/** Community sections with enough real entries; the others have no link. */
	communityOpen?: readonly string[];
	/** Whether anybody is on the token leaderboard; no link until then. */
	leaderboardOpen?: boolean;
	signedInHint: boolean;
}) {
	const pathname = useShellPathname();
	const { signedIn, viewer } = useViewer(signedInHint);
	const rail = useRef<HTMLElement>(null);
	useHeldPlace(rail, pathname);
	const bare = pathname.startsWith("/admin") || isBarePage(pathname);
	const sections = [
		...PRIMARY_NAV,
		...visibleNav(COMMUNITY_NAV, communityOpen),
	];
	useGoShortcuts({
		off: bare,
		pathname,
		sections: [
			...sections.map(({ href }) => href),
			...(leaderboardOpen ? [LEADERBOARD_NAV.href] : []),
		],
		signedIn,
	});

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

	if (bare) {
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

	// Each row's place in the column, counted down the list: Home, Search,
	// the sections, the leaderboard while it is open, then Saved.
	const leaderboardAt = sections.length + 2;
	const savedAt = leaderboardAt + (leaderboardOpen ? 1 : 0);

	return (
		<aside
			aria-label="Site menu"
			className={RAIL_ASIDE}
			data-site-rail=""
			ref={rail}
		>
			<div className={RAIL_PANEL}>
				<Link
					aria-label="Update Night home"
					// The titan.tf rail's proportions: a mark of about two thirds of
					// a 48px row, centred over the column of icons.
					className={RAIL_LOGO}
					href={HOME_HREF}
				>
					<span className="grid size-12 shrink-0 place-items-center">
						{/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
						{/* biome-ignore lint/correctness/useImageSize: SVG logo scales via CSS */}
						<img
							alt=""
							className="size-8 invert dark:invert-0"
							src="/logo.svg"
						/>
					</span>
					<span
						aria-hidden="true"
						className="rail-label pr-4 pl-1 font-semibold text-[18px] text-foreground leading-6"
					>
						Update Night
						<span className="block font-normal text-[12px] text-foreground/60 leading-4">
							Social network for builders
						</span>
					</span>
				</Link>

				{/* The list and its action sit in the middle of the height; the
				    logo keeps the top and the account the foot. Both ends take the
				    same room, so the middle is the middle of the window. In a
				    window too short for all of it, only the list scrolls
				    (RAIL_LIST), so the action under it is never cut off or hidden. */}
				<div className="flex min-h-0 w-full flex-1 flex-col items-stretch justify-center py-3">
					{/* One even list, as on titan.tf: no runs and no gaps between
					    them. Search comes right after Home. Your profile and the docs
					    are in the account menu at the foot (user-menu.tsx). */}
					<nav aria-label="Main navigation" className={RAIL_LIST}>
						<RailLink index={0} item={HOME_NAV} pathname={pathname} />
						<button
							aria-current={searching ? "page" : undefined}
							aria-keyshortcuts={shortcutAria("search")}
							className={ROW}
							onClick={openSearch}
							type="button"
						>
							<RailIcon active={searching} href="/search" />
							<span className="rail-label" style={place(1)}>
								Search
							</span>
							<RailKeys id="search" />
						</button>
						{sections.map((item, at) =>
							item.href === STACKS_PATH ? (
								<StacksLink
									index={at + 2}
									item={item}
									key={item.href}
									pathname={pathname}
								/>
							) : (
								<RailLink
									index={at + 2}
									item={item}
									key={item.href}
									pathname={pathname}
								/>
							)
						)}
						{leaderboardOpen && (
							<RailLink
								index={leaderboardAt}
								item={LEADERBOARD_NAV}
								pathname={pathname}
							/>
						)}
						{signedIn && (
							<RailLink index={savedAt} item={SAVED_NAV} pathname={pathname} />
						)}
					</nav>
					<div className="shrink-0 pt-4 pb-2 [@media(min-height:860px)]:pt-5">
						{signedIn ? (
							<Link
								aria-keyshortcuts={shortcutAria("write")}
								className={RAIL_ACTION}
								href={COMPOSE_HREF}
								onClick={compose}
								title={withKeys("Write a post", "write")}
							>
								<span className="grid size-12 shrink-0 place-items-center">
									<Plus
										aria-hidden="true"
										className="size-6"
										strokeWidth={2.2}
									/>
								</span>
								<span className="rail-label pr-7" style={LATE}>
									Post
								</span>
							</Link>
						) : (
							<Link className={RAIL_ACTION} href={SIGN_IN_HREF}>
								<span className="grid size-12 shrink-0 place-items-center">
									<LogIn
										aria-hidden="true"
										className="size-[22px]"
										strokeWidth={2.2}
									/>
								</span>
								<span className="rail-label pr-7" style={LATE}>
									Sign in
								</span>
							</Link>
						)}
					</div>
				</div>

				{/* Always as tall as the logo's room at the top, signed in or not,
				    so the middle stays the middle. */}
				<div className={RAIL_FOOT}>
					{viewer && <AccountMenu user={viewer} variant="chip" />}
					{signedIn && !viewer && (
						// The room of the account chip while the session loads.
						<div aria-hidden="true" className="flex items-center gap-2.5 p-1">
							<Skeleton className="size-10 shrink-0 rounded-full" />
							<span className="rail-label" style={LATE}>
								<Skeleton className="h-4 w-24 rounded-full" />
							</span>
						</div>
					)}
				</div>
			</div>
		</aside>
	);
}
