import { Link, useRouterState } from "@tanstack/react-router";

import { authClient } from "@/lib/auth-client";
import OrgSwitcher from "./org-switcher";
import UserMenu from "./user-menu";

const navLinks = [
	{ to: "/search", label: "Search" },
	{ to: "/tools", label: "Tools" },
	{ to: "/skills", label: "Skills" },
	{ to: "/mcp", label: "MCP" },
	{ to: "/news", label: "News" },
	{ to: "/ai", label: "AI Chat" },
] as const;

const adminLinks = [
	{ label: "Dashboard", href: "/admin/" },
	{ label: "Entries", href: "/admin/entries" },
	{ label: "News", href: "/admin/news" },
	{ label: "Scrape", href: "/admin/scrape" },
	{ label: "Import", href: "/admin/ingest/bulk" },
	{ label: "Sponsorships", href: "/admin/sponsorships" },
	{ label: "Users", href: "/admin/users" },
] as const;

export default function Header() {
	const { data: session } = authClient.useSession();
	const { location } = useRouterState();
	const isAdmin = location.pathname.startsWith("/admin");

	return (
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
					{isAdmin
						? adminLinks.map(({ label, href }) => (
								<Link
									activeOptions={href === "/admin/" ? { exact: true } : undefined}
									className="rounded-full px-3 py-1 font-medium text-foreground/30 text-sm transition-colors hover:bg-foreground/5 hover:text-foreground/70 aria-[current=page]:text-foreground/90 aria-[current=page]:bg-foreground/5"
									key={href}
									to={href as "/admin"}
								>
									{label}
								</Link>
							))
						: navLinks.map(({ to, label }) => (
								<Link
									className="rounded-full px-3 py-1 font-medium text-foreground/30 text-sm transition-colors hover:bg-foreground/5 hover:text-foreground/70 aria-[current=page]:text-foreground/90"
									key={to}
									to={to}
								>
									{label}
								</Link>
							))}
					{!isAdmin && session && (
						<Link
							className="rounded-full px-3 py-1 font-medium text-foreground/30 text-sm transition-colors hover:bg-foreground/5 hover:text-foreground/70 aria-[current=page]:text-foreground/90"
							to="/dashboard"
						>
							Dashboard
						</Link>
					)}
					{!isAdmin && session && (
						<Link
							className="rounded-full px-3 py-1 font-medium text-foreground/30 text-sm transition-colors hover:bg-foreground/5 hover:text-foreground/70 aria-[current=page]:text-foreground/90"
							to="/library"
						>
							Library
						</Link>
					)}
				</nav>
				<div className="ml-auto flex items-center gap-2">
					<div className="hidden sm:flex">
						<UserMenu />
					</div>
				</div>
			</div>
		</header>
	);
}
