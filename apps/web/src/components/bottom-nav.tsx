"use client";

import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { Home, LayoutGrid, Newspaper, Search, User } from "lucide-react";
import Link from "next/link";
import type { ElementType, ReactNode } from "react";
import { useEffect, useState } from "react";

import { ONBOARD_AGENT_LABEL } from "@/src/components/agent-onboarding/agent-onboarding-button";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";
import { StackCountChip } from "@/src/components/stacks/stacks-header";
import { AccountMenu } from "@/src/components/user-menu";
import { openAgentOnboarding } from "@/src/lib/agent-onboarding-events";
import { visibleNav } from "@/src/lib/community-sections";
import {
	COMMUNITY_NAV,
	DEALS_NAV,
	HOME_HREF,
	isActive,
	isAnyActive,
	isBarePage,
	isItemActive,
	LEADERBOARD_NAV,
	type NavItem,
	PRIMARY_NAV,
	PUBLISHERS_NAV,
	SIGN_IN_HREF,
	TAB_HOME,
	TAB_ITEM,
} from "@/src/lib/nav";
import { useShellPathname } from "@/src/lib/page-under-dialog";
import { openSearch } from "@/src/lib/search-events";
import { DOCS_URL } from "@/src/lib/site";
import { STACKS_PATH } from "@/src/lib/stack-redirects";
import { useViewer } from "@/src/lib/use-viewer";

const itemClass = TAB_ITEM;

// The Browse sheet holds every section that is not a tab of the bar: small
// screens have no header, so this is the way to all of them.
const CATALOG_ITEMS: readonly NavItem[] = [
	...PRIMARY_NAV,
	PUBLISHERS_NAV,
	DEALS_NAV,
];
const MORE_ITEMS: readonly NavItem[] = [
	{ label: "AI chat", href: "/ai", description: "Ask about tools and news" },
	{ label: "Pricing", href: "/pricing", description: "Update Night Pro" },
	{ label: "Docs", href: DOCS_URL, description: "Guides and the API" },
];
// News has its own tab, so it does not light Browse.
const BROWSE_ITEMS = [
	...CATALOG_ITEMS,
	...COMMUNITY_NAV,
	LEADERBOARD_NAV,
	...MORE_ITEMS,
].filter((item) => item.href !== "/news");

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
			<TabIcon active={active} icon={Icon} />
			<span className="font-medium text-[10px]">{label}</span>
		</Link>
	);
}

/**
 * A tab's icon, as the titan.tf phone bar draws it: 24px, stroke 1.8, and 2.4
 * on the current page. The colour comes from the tab: the ink at 75%, full
 * on the current page.
 */
function TabIcon({
	active,
	icon: Icon,
}: {
	active: boolean;
	icon: ElementType;
}) {
	return (
		<Icon
			aria-hidden="true"
			className="size-6"
			strokeWidth={active ? 2.4 : 1.8}
		/>
	);
}

const SHEET_ROW =
	"flex min-h-12 w-full items-baseline justify-between gap-4 rounded-2xl px-3 py-2.5 text-left text-[17px] text-foreground tracking-[-0.01em] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring active:bg-frame aria-[current=page]:bg-frame aria-[current=page]:font-semibold";
const SHEET_ROW_NOTE =
	"min-w-0 truncate font-normal text-[13.5px] text-foreground/45 tracking-normal";

function SheetLinks({
	children,
	counts,
	items,
	pathname,
	title,
}: {
	children?: ReactNode;
	/** A count to show after a row's word, by the row's address. */
	counts?: Readonly<Record<string, number>>;
	items: readonly NavItem[];
	pathname: string;
	title: string;
}) {
	return (
		<section className="pt-4 first:pt-0">
			<h3 className="px-3 pb-1 text-[13px] text-foreground/45">{title}</h3>
			{items.map((item) => (
				<Link
					aria-current={isItemActive(pathname, item) ? "page" : undefined}
					className={SHEET_ROW}
					href={item.href}
					key={item.href}
				>
					<span className="flex shrink-0 items-center gap-2 self-center">
						{item.label}
						{(counts?.[item.href] ?? 0) > 0 && (
							<StackCountChip count={counts?.[item.href] ?? 0} />
						)}
					</span>
					{item.description && (
						<span className={SHEET_ROW_NOTE}>{item.description}</span>
					)}
				</Link>
			))}
			{children}
		</section>
	);
}

/** The Browse tab: a sheet from the foot of the screen with every section. */
function BrowseSheet({
	communityOpen,
	leaderboardOpen,
	pathname,
	signedIn,
}: {
	communityOpen: readonly string[];
	leaderboardOpen: boolean;
	pathname: string;
	/** A signed-in person finds "Onboard your agent" in the "You" menu. */
	signedIn: boolean;
}) {
	const [open, setOpen] = useState(false);
	const active = open || isAnyActive(pathname, BROWSE_ITEMS);
	// Stacks carries how many items your stack holds, as the rail does.
	const { items: stackItems } = useCatalogCart();
	const counts = { [STACKS_PATH]: stackItems.length };
	// Only the community sections with enough real entries have a row.
	const community = visibleNav(COMMUNITY_NAV, communityOpen);

	// A link of the sheet closes it once it has gone to its page.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the page changes, whatever it is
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
				<TabIcon active={active} icon={LayoutGrid} />
				<span className="font-medium text-[10px]">Browse</span>
			</button>
			<Credenza onOpenChange={setOpen} open={open}>
				<CredenzaContent side="bottom">
					<CredenzaHeader className="px-6 pt-6 pb-3">
						<CredenzaTitle className="text-[19px]">Browse</CredenzaTitle>
						<CredenzaDescription>
							The directory, the community and the rest of Update Night.
						</CredenzaDescription>
					</CredenzaHeader>
					<nav
						aria-label="Browse"
						className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-5 max-sm:-mx-3 max-sm:overflow-visible max-sm:p-0"
					>
						<SheetLinks
							items={CATALOG_ITEMS}
							pathname={pathname}
							title="Catalog"
						/>
						<SheetLinks
							counts={counts}
							items={
								leaderboardOpen ? [...community, LEADERBOARD_NAV] : community
							}
							pathname={pathname}
							title="Community"
						/>
						<SheetLinks items={MORE_ITEMS} pathname={pathname} title="More">
							{!signedIn && (
								<button
									aria-haspopup="dialog"
									className={SHEET_ROW}
									onClick={() => {
										setOpen(false);
										openAgentOnboarding();
									}}
									type="button"
								>
									{ONBOARD_AGENT_LABEL}
									<span className={SHEET_ROW_NOTE}>MCP for your AI agent</span>
								</button>
							)}
						</SheetLinks>
					</nav>
				</CredenzaContent>
			</Credenza>
		</>
	);
}

/**
 * The tab bar of phones (under 640px, where even the folded rail does not
 * fit), after the one on jiaweing.com: two items on each side and a round
 * Home button raised over the middle. It floats over the page, which fades
 * out under it, so it needs no line on top. Browse opens every section and
 * the last tab is the account menu, so these screens need no header.
 */
export default function BottomNav({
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

	if (pathname.startsWith("/admin") || isBarePage(pathname)) {
		return null;
	}

	const home = isActive(pathname, HOME_HREF);

	return (
		<nav
			aria-label="Mobile navigation"
			className="pointer-events-none absolute inset-x-0 bottom-0 z-40 lg:hidden"
		>
			<div
				aria-hidden="true"
				className="absolute inset-x-0 -top-8 bottom-0 bg-[linear-gradient(to_top,var(--background)_62%,transparent)]"
			/>
			<div
				className="pointer-events-auto relative mx-auto grid max-w-xl grid-cols-5 items-center px-4 pt-3"
				style={{ paddingBottom: "max(14px, env(safe-area-inset-bottom))" }}
			>
				<BrowseSheet
					communityOpen={communityOpen}
					leaderboardOpen={leaderboardOpen}
					pathname={pathname}
					signedIn={signedIn}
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
					<TabIcon active={isActive(pathname, "/search")} icon={Search} />
					<span className="font-medium text-[10px]">Search</span>
				</button>
				{viewer && <AccountMenu user={viewer} variant="tab" />}
				{signedIn && !viewer && (
					// The room of the account tab while the session loads.
					<span
						aria-hidden="true"
						className="flex flex-col items-center gap-1 py-1"
					>
						<Skeleton className="size-6 rounded-full" />
						<span className="font-medium text-[10px] text-foreground/75">
							You
						</span>
					</span>
				)}
				{!signedIn && (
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
					className={TAB_HOME}
					href={HOME_HREF}
				>
					<Home
						aria-hidden="true"
						className="size-6"
						data-stroke="kept"
						strokeWidth={home ? 2.2 : 2}
					/>
				</Link>
			</div>
		</nav>
	);
}
