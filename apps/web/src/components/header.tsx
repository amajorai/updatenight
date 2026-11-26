"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { MenuIcon, MessageSquareIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CartNavLink } from "@/src/components/cart-action-button";
import { authClient } from "@/src/lib/auth-client";
import OrgSwitcher from "./org-switcher";
import { RequestToolDialog } from "./request-tool-dialog";
import { SearchDialog } from "./search-dialog";
import UserMenu from "./user-menu";

const directoryLinks = [
	{ label: "AI tools directory", href: "/directory" },
	{ label: "Components", href: "/libraries" },
	{ label: "Tools", href: "/tools" },
	{ label: "Skills", href: "/skills" },
	{ label: "MCP", href: "/mcp" },
	{ label: "News", href: "/news" },
] as const;

const navLinkClass =
	"rounded-full px-2.5 py-1 font-medium text-foreground/50 text-sm transition-colors hover:bg-foreground/5 hover:text-foreground aria-[current=page]:text-foreground";

const discoveryLinks = [
	{ label: "Explore", href: "/" },
	{ label: "Projects", href: "/projects" },
	{ label: "People", href: "/talent" },
	{ label: "Challenges", href: "/events" },
] as const;

function DirectoryMenu() {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger className={navLinkClass}>
				Directory
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-40">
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
					{hasSession && !isAdmin && (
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
					{!isAdmin && (
						<nav
							aria-label="Main navigation"
							className="absolute inset-y-0 left-1/2 hidden -translate-x-1/2 items-center gap-0.5 sm:flex"
						>
							{discoveryLinks.map(({ href, label }) => (
								<Link
									aria-current={pathname === href ? "page" : undefined}
									className={navLinkClass}
									href={href}
									key={href}
								>
									{label}
								</Link>
							))}
							<DirectoryMenu />
							{hasSession && (
								<Link className={navLinkClass} href="/library">
									Library
								</Link>
							)}
							<RequestToolDialog />
						</nav>
					)}
					<div className="ml-auto flex items-center gap-2">
						<div className="flex items-center gap-1">
							<CartNavLink />
							<Button
								aria-label="Search"
								className="h-auto gap-2 rounded-full px-2 py-1.5 text-foreground/50 hover:text-foreground"
								onClick={() => setSearchOpen(true)}
								variant="ghost"
							>
								<SearchIcon className="h-4 w-4" />
								<kbd className="hidden items-center gap-0.5 rounded border border-border bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground/40 lg:flex">
									<span>⌘</span>K
								</kbd>
							</Button>
						</div>
						<div className="hidden items-center gap-1 sm:flex">
							<Link
								aria-label="AI Chat"
								className="rounded-full p-2 text-foreground/50 transition-colors hover:bg-foreground/5 hover:text-foreground"
								href="/ai"
							>
								<MessageSquareIcon className="h-4 w-4" />
							</Link>
							<UserMenu />
						</div>
						<div className="sm:hidden">
							<DropdownMenu>
								<DropdownMenuTrigger
									aria-label="More navigation"
									className="rounded-full p-2 text-foreground/60 hover:bg-foreground/5"
								>
									<MenuIcon className="size-4" />
								</DropdownMenuTrigger>
								<DropdownMenuContent align="end">
									{directoryLinks.map(({ href, label }) => (
										<DropdownMenuItem
											className="cursor-pointer"
											key={href}
											render={<Link href={href} />}
										>
											{label}
										</DropdownMenuItem>
									))}
									{hasSession && (
										<DropdownMenuItem
											className="cursor-pointer"
											render={<Link href="/library" />}
										>
											Library
										</DropdownMenuItem>
									)}
									<DropdownMenuItem
										className="cursor-pointer"
										render={<Link href="/ai" />}
									>
										AI Chat
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
						</div>
					</div>
				</div>
			</header>
		</>
	);
}
