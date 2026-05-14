import { Link } from "@tanstack/react-router";
import { House, MessageCircle, Newspaper, Search } from "lucide-react";
import type { ElementType } from "react";

import UserMenu from "./user-menu";

const leftItems = [
	{ to: "/", label: "Home", icon: House, exact: true },
	{ to: "/search", label: "Search", icon: Search },
] as const;

const rightItems = [
	{ to: "/ai", label: "AI Chat", icon: MessageCircle },
	{ to: "/news", label: "News", icon: Newspaper },
] as const;

function NavLink({
	to,
	label,
	icon: Icon,
	exact,
}: {
	to: string;
	label: string;
	icon: ElementType;
	exact?: boolean;
}) {
	return (
		<Link
			activeOptions={exact ? { exact: true } : undefined}
			activeProps={{ className: "text-foreground" }}
			aria-label={label}
			className="flex flex-1 items-center justify-center py-4 text-foreground/40 transition-colors"
			to={to}
		>
			<Icon className="h-5 w-5" />
		</Link>
	);
}

export default function BottomNav() {
	return (
		<nav
			className="flex sm:hidden shrink-0 w-full"
			style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
		>
			{leftItems.map(({ to, label, icon, exact }) => (
				<NavLink exact={exact} icon={icon} key={to} label={label} to={to} />
			))}
			<UserMenu variant="nav" />
			{rightItems.map(({ to, label, icon }) => (
				<NavLink icon={icon} key={to} label={label} to={to} />
			))}
		</nav>
	);
}
