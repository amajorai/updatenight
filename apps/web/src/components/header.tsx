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
import { ChevronDownIcon, MenuIcon, SearchIcon } from "lucide-react";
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
import UserMenu from "./user-menu";

const navLinkClass =
	"inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium text-foreground/55 text-sm outline-none transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:text-foreground";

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
			<header className="sticky top-0 z-30 bg-muted/90 backdrop-blur-sm dark:bg-background/90">
				<div className="flex h-14 w-full items-center gap-2 px-4 sm:px-6">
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
						<span className="ml-1 rounded bg-foreground/10 px-1.5 py-0.5 font-medium text-foreground/50 text-xs">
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
						<Button
							aria-label="Search"
							className="hidden h-8 gap-2 rounded-full px-2 text-foreground/55 hover:text-foreground sm:inline-flex lg:w-52 lg:justify-start lg:border lg:border-border lg:bg-background/60 lg:px-3"
							onClick={() => setSearchOpen(true)}
							variant="ghost"
						>
							<SearchIcon aria-hidden="true" className="size-4 shrink-0" />
							<span className="hidden flex-1 text-left font-normal text-sm lg:inline">
								Search
							</span>
							<kbd className="hidden items-center gap-0.5 rounded border border-border bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground/50 lg:flex">
								<span>⌘</span>K
							</kbd>
						</Button>
						<CartNavLink />
						{hasSession && (
							<Link
								aria-current={
									pathname.startsWith(SAVED_HREF) ? "page" : undefined
								}
								className={cn(navLinkClass, "hidden sm:inline-flex")}
								href={SAVED_HREF}
							>
								Saved
							</Link>
						)}
						<div className={cn(!hasSession && "hidden sm:block")}>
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
