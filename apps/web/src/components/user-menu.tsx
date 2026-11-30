"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { ThemePicker } from "@updatenight/ui/components/theme-picker";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import {
	BookMarked,
	BotMessageSquare,
	BriefcaseBusiness,
	Cable,
	Gift,
	Layers,
	LogOut,
	Megaphone,
	MessageSquare,
	Settings,
	Shield,
	Sparkles,
	TerminalSquare,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authClient } from "@/src/lib/auth-client";
import { purgeUserData } from "@/src/lib/offline/messages";
import { OrgSubmenu } from "./org-switcher";

const itemClass = "cursor-pointer gap-2";
const iconClass = "size-3.5 text-muted-foreground";

const externalLinks = [
	{
		label: "CLI",
		href: "https://github.com/amajorai/updatenight-cli",
		icon: TerminalSquare,
	},
	{
		label: "MCP server",
		href: "https://github.com/amajorai/updatenight-mcp",
		icon: Cable,
	},
	{
		label: "Agent skill",
		href: "https://github.com/amajorai/updatenight-skill",
		icon: BotMessageSquare,
	},
] as const;

function DropdownContent({
	session,
	isAdmin,
	onSignOut,
}: {
	session: {
		user: {
			name?: string | null;
			email?: string | null;
			image?: string | null;
		};
	};
	isAdmin: boolean;
	onSignOut: () => void;
}) {
	const docsUrl = process.env.NEXT_PUBLIC_DOCS_URL;

	return (
		<DropdownMenuContent align="end" className="w-60 p-1.5">
			<DropdownMenuItem
				className="cursor-pointer gap-2.5 py-2"
				render={<Link href="/profile" />}
			>
				<UserAvatar
					className="h-7 w-7 shrink-0"
					image={session.user.image}
					name={session.user.name}
				/>
				<div className="min-w-0">
					<p className="truncate font-medium text-sm leading-none">
						{session.user.name}
					</p>
					<p className="mt-1 truncate text-muted-foreground text-xs leading-none">
						{session.user.email}
					</p>
				</div>
			</DropdownMenuItem>
			<OrgSubmenu />
			<DropdownMenuSeparator />
			<DropdownMenuItem className={itemClass} render={<Link href="/library" />}>
				<BookMarked className={iconClass} />
				Saved
			</DropdownMenuItem>
			<DropdownMenuItem className={itemClass} render={<Link href="/cart" />}>
				<Layers className={iconClass} />
				Stack
			</DropdownMenuItem>
			<DropdownMenuItem className={itemClass} render={<Link href="/ai" />}>
				<MessageSquare className={iconClass} />
				AI chat
			</DropdownMenuItem>
			<DropdownMenuItem
				className={itemClass}
				render={<Link href="/portfolio" />}
			>
				<BriefcaseBusiness className={iconClass} />
				Builder portfolio
			</DropdownMenuItem>
			<DropdownMenuSeparator />
			<DropdownMenuItem className={itemClass} render={<Link href="/pricing" />}>
				<Sparkles className="size-3.5" />
				Get Pro
			</DropdownMenuItem>
			<DropdownMenuItem
				className={itemClass}
				render={<Link href="/advertise" />}
			>
				<Megaphone className={iconClass} />
				Advertise
			</DropdownMenuItem>
			<DropdownMenuItem
				className={itemClass}
				render={<Link href="/account/referrals" />}
			>
				<Gift className={iconClass} />
				Invite friends
			</DropdownMenuItem>
			<DropdownMenuItem className={itemClass} render={<Link href="/account" />}>
				<Settings className={iconClass} />
				Account settings
			</DropdownMenuItem>
			{isAdmin && (
				<DropdownMenuItem className={itemClass} render={<Link href="/admin" />}>
					<Shield className={iconClass} />
					Admin
				</DropdownMenuItem>
			)}
			<DropdownMenuSeparator />
			{externalLinks.map(({ label, href, icon: Icon }) => (
				<DropdownMenuItem
					className={itemClass}
					key={href}
					render={
						// biome-ignore lint/a11y/useAnchorContent: content is passed as menu item children
						<a href={href} rel="noopener noreferrer" target="_blank" />
					}
				>
					<Icon className={iconClass} />
					{label}
				</DropdownMenuItem>
			))}
			{docsUrl && (
				<DropdownMenuItem
					className={itemClass}
					render={
						// biome-ignore lint/a11y/useAnchorContent: content is passed as menu item children
						<a href={docsUrl} rel="noopener noreferrer" target="_blank" />
					}
				>
					<BookMarked className={iconClass} />
					Docs
				</DropdownMenuItem>
			)}
			<DropdownMenuSeparator />
			<ThemePicker />
			<DropdownMenuSeparator />
			<DropdownMenuItem
				className={itemClass}
				onClick={onSignOut}
				variant="destructive"
			>
				<LogOut className="size-3.5" />
				Sign out
			</DropdownMenuItem>
		</DropdownMenuContent>
	);
}

export default function UserMenu() {
	const router = useRouter();
	const { data: session, isPending } = authClient.useSession();
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

	const handleSignOut = async () => {
		// Pages and data kept for offline use belong to this visitor: they are
		// deleted before the sign-out request and again after it.
		await purgeUserData();
		await authClient.signOut({
			fetchOptions: {
				onSuccess: async () => {
					await purgeUserData();
					router.push("/");
				},
			},
		});
	};

	if (!mounted || isPending) {
		return <Skeleton className="h-7 w-7 rounded-full" />;
	}

	if (!session) {
		return (
			<Link className={buttonVariants({ size: "sm" })} href="/login">
				Sign in
			</Link>
		);
	}

	const role = (session.user as { role?: string }).role ?? "user";
	const isAdmin = role === "admin" || role === "editor";

	return (
		<DropdownMenu>
			<DropdownMenuTrigger className="cursor-pointer rounded-full border-0 bg-transparent p-0 outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring">
				<UserAvatar image={session.user.image} name={session.user.name} />
			</DropdownMenuTrigger>
			<DropdownContent
				isAdmin={isAdmin}
				onSignOut={handleSignOut}
				session={session}
			/>
		</DropdownMenu>
	);
}
