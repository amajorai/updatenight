import { Link, useNavigate } from "@tanstack/react-router";
import { DEFAULT_DOCS_URL } from "@updatenight/env/site";
import { env } from "@updatenight/env/web";
import { Button } from "@updatenight/ui/components/button";
import {
	DropDrawer,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import {
	type UserMenuItem,
	UserMenuContent,
	updateNightToolLinks,
} from "@updatenight/ui/components/user-menu-content";
import {
	BookMarked,
	Megaphone,
	Settings,
	Shield,
	Sparkles,
	User,
} from "lucide-react";
import { ADS_ENABLED } from "@/lib/ads-flag";
import { authClient } from "@/lib/auth-client";

type MenuHref =
	| "/account"
	| "/admin"
	| "/advertise"
	| "/library"
	| "/pricing"
	| "/profile";

function menuSections(isAdmin: boolean): UserMenuItem<MenuHref>[][] {
	const links: UserMenuItem<MenuHref>[] = [
		{ href: "/library", icon: BookMarked, label: "Library" },
		// Only while the advertising plans are on (ads-flag).
		...(ADS_ENABLED
			? [{ href: "/advertise" as const, icon: Megaphone, label: "Advertise" }]
			: []),
		{ href: "/account", icon: Settings, label: "Account Settings" },
	];
	if (isAdmin) {
		links.push({ href: "/admin", icon: Shield, label: "Admin Panel" });
	}
	return [
		[{ href: "/pricing", icon: Sparkles, label: "Get Pro", strong: true }],
		links,
		updateNightToolLinks(env.VITE_DOCS_URL ?? DEFAULT_DOCS_URL, { withDocs: true }),
	];
}

export default function UserMenu({
	variant = "default",
}: {
	variant?: "default" | "nav";
}) {
	const navigate = useNavigate();
	const { data: session, isPending } = authClient.useSession();

	const handleSignOut = () => {
		authClient.signOut({
			fetchOptions: {
				onSuccess: () => navigate({ to: "/" }),
			},
		});
	};

	if (isPending) {
		return variant === "nav" ? (
			<div className="flex flex-1 items-center justify-center py-4">
				<Skeleton className="h-5 w-5 rounded-full" />
			</div>
		) : (
			<Skeleton className="h-7 w-7 rounded-full" />
		);
	}

	if (!session) {
		if (variant === "nav") {
			return (
				<Link
					className="flex flex-1 items-center justify-center py-4 text-foreground/40 transition-colors hover:text-foreground"
					to="/login"
				>
					<User className="h-5 w-5" />
				</Link>
			);
		}
		return (
			<Link to="/login">
				<Button size="sm">Sign in</Button>
			</Link>
		);
	}

	const role = (session.user as { role?: string }).role ?? "user";
	const isAdmin = role === "admin" || role === "editor";

	return (
		<DropDrawer>
			{variant === "nav" ? (
				<DropDrawerTrigger className="flex flex-1 items-center justify-center py-4 text-foreground/40 outline-none transition-colors hover:text-foreground">
					<UserAvatar
						className="h-5 w-5"
						image={session.user.image}
						name={session.user.name}
					/>
				</DropDrawerTrigger>
			) : (
				<DropDrawerTrigger className="cursor-pointer rounded-full border-0 bg-transparent p-0 outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring">
					<UserAvatar image={session.user.image} name={session.user.name} />
				</DropDrawerTrigger>
			)}
			<UserMenuContent<MenuHref>
				className="w-56 p-1.5"
				linkProps={(href) => ({ onClick: () => navigate({ to: href }) })}
				onSignOut={handleSignOut}
				profileHref="/profile"
				sections={menuSections(isAdmin)}
				signOutLabel="Sign Out"
				user={session.user}
			/>
		</DropDrawer>
	);
}
