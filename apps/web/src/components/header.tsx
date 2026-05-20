import { Link, useRouterState } from "@tanstack/react-router";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Button } from "@updatenight/ui/components/button";
import { MessageSquareIcon, SearchIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { authClient } from "@/lib/auth-client";
import OrgSwitcher from "./org-switcher";
import { SearchDialog } from "./search-dialog";
import UserMenu from "./user-menu";

const adminLinks = [
	{ label: "Dashboard", href: "/admin/" },
	{ label: "Entries", href: "/admin/entries" },
	{ label: "News", href: "/admin/news" },
	{ label: "Scrape", href: "/admin/scrape" },
	{ label: "Sponsorships", href: "/admin/sponsorships" },
	{ label: "Users", href: "/admin/users" },
] as const;

const directoryLinks = [
	{ label: "Tools", to: "/tools" },
	{ label: "Skills", to: "/skills" },
	{ label: "MCP", to: "/mcp" },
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
				{directoryLinks.map(({ label, to }) => (
					<DropdownMenuItem key={to} asChild className="cursor-pointer">
						<Link to={to}>{label}</Link>
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}


export default function Header() {
	const { data: session } = authClient.useSession();
	const { location } = useRouterState();
	const isAdmin = location.pathname.startsWith("/admin");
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
				<Link className="flex items-center" to="/">
					<img
						alt="Update Night"
						className="h-4 w-auto dark:invert-0 invert"
						src="/logo.svg"
					/>
				</Link>
				{session && !isAdmin && (
					<>
						<span className="mx-2 text-foreground/20 select-none">/</span>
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
								activeOptions={href === "/admin/" ? { exact: true } : undefined}
								className="rounded-full px-3 py-1 font-medium text-foreground/30 text-sm transition-colors hover:bg-foreground/5 hover:text-foreground/70 aria-[current=page]:text-foreground/90 aria-[current=page]:bg-foreground/5"
								key={href}
								to={href as "/admin"}
							>
								{label}
							</Link>
						))
					) : (
						<>
							<DirectoryMenu />
							<Link className={navLinkClass} to="/news">
								News
							</Link>
							{session && (
								<Link className={navLinkClass} to="/dashboard">
									Dashboard
								</Link>
							)}
							{session && (
								<Link className={navLinkClass} to="/library">
									Library
								</Link>
							)}
							<Link className={navLinkClass} to="/advertise">
								Advertise
							</Link>
						</>
				)}
			</nav>
			<div className="ml-auto flex items-center gap-2">
				<div className="hidden sm:flex items-center gap-1">
					<Button
						aria-label="Search"
						variant="ghost"
						className="gap-2 rounded-full px-2 py-1.5 text-foreground/30 hover:text-foreground/70 h-auto"
						onClick={() => setSearchOpen(true)}
					>
						<SearchIcon className="h-4 w-4" />
						<kbd className="hidden items-center gap-0.5 rounded border border-border bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground/40 lg:flex">
							<span>⌘</span>K
						</kbd>
					</Button>
					<Link
						aria-label="Chat"
						className="rounded-full p-2 text-foreground/30 transition-colors hover:bg-foreground/5 hover:text-foreground/70 aria-[current=page]:text-foreground/90"
						to="/ai"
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
