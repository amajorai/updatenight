"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { MessageSquareIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { authClient } from "@/src/lib/auth-client";
import OrgSwitcher from "./org-switcher";
import { RequestToolDialog } from "./request-tool-dialog";
import { SearchDialog } from "./search-dialog";
import UserMenu from "./user-menu";

const adminLinks = [
	{ label: "Dashboard", href: "/admin/" },
	{ label: "Entries", href: "/admin/entries" },
	{ label: "News", href: "/admin/news" },
	{ label: "Publishers", href: "/admin/brands" },
	{ label: "Claims", href: "/admin/brand-claims" },
	{ label: "Scrape", href: "/admin/scrape" },
	{ label: "Sponsorships", href: "/admin/sponsorships" },
	{ label: "Requests", href: "/admin/requests" },
	{ label: "Users", href: "/admin/users" },
] as const;

const directoryLinks = [
	{ label: "Tools", href: "/tools" },
	{ label: "Skills", href: "/skills" },
	{ label: "MCP", href: "/mcp" },
] as const;

const navLinkClass =
	"rounded-full px-3 py-1 font-medium text-foreground/30 text-sm transition-colors hover:bg-foreground/5 hover:text-foreground/70 aria-[current=page]:text-foreground/90";

function DirectoryMenu() {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger className={navLinkClass}>
				Directory
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-36">
				{directoryLinks.map(({ label, href }) => (
					<DropdownMenuItem
						className="cursor-pointer"
						key={href}
						render={<Link href={href} />}
					>
						{label}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export default function Header() {
	const { data: session } = authClient.useSession();
	const pathname = usePathname();
	const isAdmin = pathname.startsWith("/admin");
	const [searchOpen, setSearchOpen] = useState(false);

	useEffect(() => {
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				setSearchOpen((prev) => !prev);
			}
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, []);

	return (
		<>
			<SearchDialog onOpenChange={setSearchOpen} open={searchOpen} />
			<header className="sticky top-0 z-30 bg-muted/90 backdrop-blur-sm dark:bg-background/90">
				<div className="relative flex h-14 w-full items-center px-6">
					<Link className="flex items-center" href="/">
						{/* biome-ignore lint/performance/noImgElement: SVG logo, no Next/Image needed */}
						{/* biome-ignore lint/correctness/useImageSize: SVG logo scales via CSS */}
						<img
							alt="Update Night"
							className="h-4 w-auto invert dark:invert-0"
							src="/logo.svg"
						/>
					</Link>
					{session && !isAdmin && (
						<>
							<span className="mx-2 select-none text-foreground/20">/</span>
							<OrgSwitcher />
						</>
					)}
					{isAdmin && (
						<span className="ml-2 rounded bg-foreground/10 px-1.5 py-0.5 font-medium text-foreground/50 text-xs">
							Admin
						</span>
					)}
					<nav className="absolute inset-y-0 left-1/2 hidden -translate-x-1/2 items-center gap-1 sm:flex">
						{isAdmin ? (
							adminLinks.map(({ label, href }) => (
								<Link
									aria-current={
										pathname === href ||
										(href !== "/admin/" && pathname.startsWith(href))
											? "page"
											: undefined
									}
									className="rounded-full px-3 py-1 font-medium text-foreground/30 text-sm transition-colors hover:bg-foreground/5 hover:text-foreground/70 aria-[current=page]:bg-foreground/5 aria-[current=page]:text-foreground/90"
									href={href}
									key={href}
								>
									{label}
								</Link>
							))
						) : (
							<>
								<DirectoryMenu />
								<Link className={navLinkClass} href="/news">
									News
								</Link>
								{session && (
									<Link className={navLinkClass} href="/library">
										Library
									</Link>
								)}
								<RequestToolDialog />
							</>
						)}
					</nav>
					<div className="ml-auto flex items-center gap-2">
						<div className="hidden items-center gap-1 sm:flex">
							<Button
								aria-label="Search"
								className="h-auto gap-2 rounded-full px-2 py-1.5 text-foreground/30 hover:text-foreground/70"
								onClick={() => setSearchOpen(true)}
								variant="ghost"
							>
								<SearchIcon className="h-4 w-4" />
								<kbd className="hidden items-center gap-0.5 rounded border border-border bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground/40 lg:flex">
									<span>⌘</span>K
								</kbd>
							</Button>
							<Link
								aria-label="Chat"
								className="rounded-full p-2 text-foreground/30 transition-colors hover:bg-foreground/5 hover:text-foreground/70 aria-[current=page]:text-foreground/90"
								href="/ai"
							>
								<MessageSquareIcon className="h-4 w-4" />
							</Link>
							<UserMenu />
						</div>
					</div>
				</div>
			</header>
		</>
	);
}
