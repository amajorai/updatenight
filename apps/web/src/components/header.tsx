import { Link } from "@tanstack/react-router";
import { LogoWordmark } from "@updatenight/icons";

import { authClient } from "@/lib/auth-client";
import UserMenu from "./user-menu";

export default function Header() {
	const { data: session } = authClient.useSession();

	return (
		<header className="sticky top-0 z-30 border-white/8 border-b bg-[#0a0a0a]/90 backdrop-blur-sm">
			<div className="container mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
				<Link className="flex items-center" to="/">
					<LogoWordmark height={20} />
				</Link>
				<nav className="hidden items-center gap-6 text-sm text-white/60 sm:flex">
					<Link className="transition-colors hover:text-white" to="/tools">
						Tools
					</Link>
					<Link className="transition-colors hover:text-white" to="/skills">
						Skills
					</Link>
					<Link className="transition-colors hover:text-white" to="/mcp">
						MCP
					</Link>
					<Link className="transition-colors hover:text-white" to="/news">
						News
					</Link>
				</nav>
				<div className="flex items-center gap-3">
					{!session && (
						<Link
							className="rounded bg-[#F5C518] px-3 py-1.5 font-semibold text-black text-xs transition-colors hover:bg-[#F5C518]/90"
							to="/pricing"
						>
							Get Pro
						</Link>
					)}
					<UserMenu />
				</div>
			</div>
		</header>
	);
}
