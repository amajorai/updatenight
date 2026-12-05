"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { cn } from "@updatenight/ui/lib/utils";
import {
	BookmarkIcon,
	ChevronDownIcon,
	MenuIcon,
	SearchIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CartNavLink } from "@/src/components/cart-action-button";
import { authClient } from "@/src/lib/auth-client";
import {
	COMMUNITY_NAV,
	HOME_HREF,
	isAnyActive,
	isItemActive,
	PRIMARY_NAV,
	PUBLISHERS_NAV,
	SAVED_HREF,
} from "@/src/lib/nav";
import { OPEN_SEARCH_EVENT } from "@/src/lib/search-events";
import { OfflineIndicator } from "./offline/offline-indicator";
import { SearchDialog } from "./search-dialog";
import { SeasonalHeaderEffects } from "./seasonal-header-effects";
import UserMenu from "./user-menu";

const navLinkClass =
	"inline-flex h-8 items-center gap-1 rounded-full px-3 text-[13.5px] text-foreground/55 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-frame aria-[current=page]:font-medium aria-[current=page]:text-foreground";

function CommunityMenu({ pathname }: { pathname: string }) {
	const active = isAnyActive(pathname, COMMUNITY_NAV);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				className={cn(navLinkClass, active && "text-foreground")}
			>
				Community
				<ChevronDownIcon aria-hidden="true" className="size-3.5 opacity-60" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-40">
				{COMMUNITY_NAV.map((item) => (
					<DropdownMenuItem
						className="cursor-pointer"
						key={item.href}
						render={
							<Link
								aria-current={isItemActive(pathname, item) ? "page" : undefined}
								href={item.href}
							/>
						}
					>
						{item.label}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function MobileMenu({
	hasSession,
	pathname,
}: {
	hasSession: boolean;
	pathname: string;
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				aria-label="Menu"
				className="rounded-full p-2 text-foreground/60 outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring"
			>
				<MenuIcon aria-hidden="true" className="size-4" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-52">
				<DropdownMenuGroup>
					<DropdownMenuLabel>Browse</DropdownMenuLabel>
					{[...PRIMARY_NAV, PUBLISHERS_NAV].map((item) => (
						<DropdownMenuItem
							className="cursor-pointer"
							key={item.href}
							render={
								<Link
									aria-current={
										isItemActive(pathname, item) ? "page" : undefined
									}
									href={item.href}
								/>
							}
						>
							{item.label}
						</DropdownMenuItem>
					))}
					{hasSession && (
						<DropdownMenuItem
							className="cursor-pointer"
							render={<Link href={SAVED_HREF} />}
						>
							Saved
						</DropdownMenuItem>
					)}
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuLabel>Community</DropdownMenuLabel>
					{COMMUNITY_NAV.map((item) => (
						<DropdownMenuItem
							className="cursor-pointer"
							key={item.href}
							render={<Link href={item.href} />}
						>
							{item.label}
						</DropdownMenuItem>
					))}
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuItem
					className="cursor-pointer"
					render={<Link href="/ai" />}
				>
					AI chat
				</DropdownMenuItem>
				<DropdownMenuItem
					className="cursor-pointer"
					render={<Link href="/cart" />}
				>
					Stack
				</DropdownMenuItem>
				<DropdownMenuItem
					className="cursor-pointer"
					render={<Link href="/pricing" />}
				>
					Pricing
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export default function Header() {
	const { data: session } = authClient.useSession();
	const pathname = usePathname() ?? "/";
	const [mounted, setMounted] = useState(false);
	const isAdmin = pathname.startsWith("/admin");
	const hasSession = mounted && Boolean(session);
	const [searchOpen, setSearchOpen] = useState(false);

	useEffect(() => {
		setMounted(true);
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				setSearchOpen((prev) => !prev);
			}
		}
		function onOpenSearch() {
			setSearchOpen(true);
		}
		document.addEventListener("keydown", onKeyDown);
		window.addEventListener(OPEN_SEARCH_EVENT, onOpenSearch);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			window.removeEventListener(OPEN_SEARCH_EVENT, onOpenSearch);
		};
	}, []);

	return (
		<>
			<SearchDialog onOpenChange={setSearchOpen} open={searchOpen} />
			<header className="absolute inset-x-0 top-0 z-30">
				<div aria-hidden="true" className="un-header-blur" />
				<SeasonalHeaderEffects />
				<div className="relative z-[1] flex h-16 w-full items-center gap-2 px-4 sm:px-6">
					<Link
						aria-label="Update Night home"
						className="flex shrink-0 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
						href={HOME_HREF}
					>
						{/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
						{/* biome-ignore lint/correctness/useImageSize: SVG logo scales via CSS */}
						<img
							alt="Update Night"
							className="h-4 w-auto invert dark:invert-0"
							src="/logo.svg"
						/>
					</Link>
					{isAdmin && (
						<span className="ml-2 rounded-full bg-foreground/[0.06] px-2.5 py-0.5 text-[13px] text-foreground/60">
							Admin
						</span>
					)}
					{!isAdmin && (
						<nav
							aria-label="Main navigation"
							className="ml-4 hidden items-center gap-0.5 md:flex"
						>
							{PRIMARY_NAV.map((item) => (
								<Link
									aria-current={
										isItemActive(pathname, item) ? "page" : undefined
									}
									className={navLinkClass}
									href={item.href}
									key={item.href}
								>
									{item.label}
								</Link>
							))}
							<CommunityMenu pathname={pathname} />
						</nav>
					)}
					<OfflineIndicator className="ml-2" />
					<div className="ml-auto flex shrink-0 items-center gap-1">
						{!isAdmin && (
							<Button
								aria-label="Search"
								className="hidden h-9 gap-2 rounded-full px-2.5 text-foreground/50 hover:bg-frame-hover hover:text-foreground focus-visible:border-transparent focus-visible:bg-frame-hover focus-visible:text-foreground focus-visible:ring-0 sm:inline-flex lg:w-64 lg:justify-start lg:bg-frame lg:px-3.5"
								onClick={() => setSearchOpen(true)}
								variant="ghost"
							>
								<SearchIcon aria-hidden="true" className="size-4 shrink-0" />
								<span className="hidden flex-1 text-left font-normal text-[13.5px] lg:inline">
									Search tools, skills, MCP
								</span>
								<kbd className="hidden items-center rounded-md bg-background px-1.5 py-0.5 font-sans text-[11px] text-foreground/45 lg:flex">
									⌘K
								</kbd>
							</Button>
						)}
						<CartNavLink />
						{hasSession && !isAdmin && (
							<Link
								aria-current={
									pathname.startsWith(SAVED_HREF) ? "page" : undefined
								}
								aria-label="Saved"
								className="hidden size-9 items-center justify-center rounded-full text-foreground/55 outline-none transition-colors hover:bg-frame-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-frame aria-[current=page]:text-foreground sm:inline-flex"
								href={SAVED_HREF}
								title="Saved"
							>
								{/* The same bookmark as the phone tab bar; filled on the page. */}
								<BookmarkIcon
									aria-hidden="true"
									className={cn(
										"size-[18px]",
										pathname.startsWith(SAVED_HREF) && "fill-current"
									)}
								/>
							</Link>
						)}
						{/* A flex box, not a block, so the avatar centres on the row like
							    the bookmark and search instead of sitting on a text line. */}
						<div
							className={cn(
								"flex items-center",
								!hasSession && "hidden sm:flex"
							)}
						>
							<UserMenu />
						</div>
						{!isAdmin && (
							<div className="md:hidden">
								<MobileMenu hasSession={hasSession} pathname={pathname} />
							</div>
						)}
					</div>
				</div>
			</header>
		</>
	);
}
