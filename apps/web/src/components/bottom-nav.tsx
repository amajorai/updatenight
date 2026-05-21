import { Link } from "@tanstack/react-router";
import { BookMarked, LayoutGrid, MessageCircle, Newspaper } from "lucide-react";
import type { ElementType } from "react";

import UserMenu from "./user-menu";

const leftItems = [
	{ to: "/tools", label: "Directory", icon: LayoutGrid },
	{ to: "/news", label: "News", icon: Newspaper },
] as const;

const rightItems = [
	{ to: "/library", label: "Library", icon: BookMarked },
	{ to: "/ai", label: "AI Chat", icon: MessageCircle },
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
			{leftItems.map(({ to, label, icon }) => (
				<NavLink icon={icon} key={to} label={label} to={to} />
			))}
			<UserMenu variant="nav" />
			{rightItems.map(({ to, label, icon }) => (
				<NavLink icon={icon} key={to} label={label} to={to} />
			))}
		</nav>
	);
}
