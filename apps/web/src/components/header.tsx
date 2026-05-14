import { Link } from "@tanstack/react-router";
import { Button } from "@updatenight/ui/components/button";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { authClient } from "@/lib/auth-client";
import UserMenu from "./user-menu";

function ThemeToggle() {
	const { resolvedTheme, setTheme } = useTheme();

	return (
		<Button
			aria-label="Toggle theme"
			className="rounded-full"
			size="icon"
			variant="ghost"
			onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
		>
			<Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
			<Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
		</Button>
	);
}

const navLinks = [
	{ to: "/tools", label: "Tools" },
	{ to: "/skills", label: "Skills" },
	{ to: "/mcp", label: "MCP" },
	{ to: "/news", label: "News" },
] as const;

export default function Header() {
	const { data: session } = authClient.useSession();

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
				<nav className="absolute inset-y-0 left-1/2 hidden -translate-x-1/2 items-center gap-1 sm:flex">
					{navLinks.map(({ to, label }) => (
						<Link
							className="rounded-full px-3 py-1 font-medium text-foreground/30 text-sm transition-colors hover:bg-foreground/5 hover:text-foreground"
							key={to}
							to={to}
						>
							{label}
						</Link>
					))}
					{session && (
						<Link
							className="rounded-full px-3 py-1 font-medium text-foreground/30 text-sm transition-colors hover:bg-foreground/5 hover:text-foreground"
							to="/dashboard"
						>
							Dashboard
						</Link>
					)}
					{session && (
						<Link
							className="rounded-full px-3 py-1 font-medium text-foreground/30 text-sm transition-colors hover:bg-foreground/5 hover:text-foreground"
							to="/library"
						>
							Library
						</Link>
					)}
				</nav>
				<div className="ml-auto flex items-center gap-2">
					{!session && (
						<Link
							className="rounded-full bg-[#F5C518] px-3 py-1 font-medium text-black text-xs transition-colors hover:bg-[#F5C518]/90"
							to="/pricing"
						>
							Get Pro
						</Link>
					)}
					<ThemeToggle />
					<UserMenu />
				</div>
			</div>
		</header>
	);
}
