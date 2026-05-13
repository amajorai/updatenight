import { Link } from "@tanstack/react-router";
import { LogoWordmark } from "@updatenight/icons";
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
			size="icon"
			variant="ghost"
			onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
		>
			<Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
			<Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
		</Button>
	);
}

export default function Header() {
	const { data: session } = authClient.useSession();

	return (
		<header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur-sm">
			<div className="container mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
				<Link className="flex items-center" to="/">
					<LogoWordmark height={20} />
				</Link>
				<nav className="hidden items-center gap-6 text-muted-foreground text-sm sm:flex">
					<Link className="transition-colors hover:text-foreground" to="/tools">
						Tools
					</Link>
					<Link
						className="transition-colors hover:text-foreground"
						to="/skills"
					>
						Skills
					</Link>
					<Link className="transition-colors hover:text-foreground" to="/mcp">
						MCP
					</Link>
					<Link className="transition-colors hover:text-foreground" to="/news">
						News
					</Link>
				</nav>
				<div className="flex items-center gap-3">
					{!session && (
						<Link
							className="rounded bg-[#F5C518] px-3 py-1.5 font-medium text-black text-xs transition-colors hover:bg-[#F5C518]/90"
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
