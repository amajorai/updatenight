"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import {
	UserMenuContent,
	type UserMenuItem,
	updateNightToolLinks,
} from "@updatenight/ui/components/user-menu-content";
import {
	BookMarked,
	BriefcaseBusiness,
	Ellipsis,
	Gift,
	Layers,
	Megaphone,
	MessageSquare,
	Settings,
	Shield,
	Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/src/lib/auth-client";
import { purgeUserData } from "@/src/lib/offline/messages";
import {
	SIGN_OUT_FAILED_TOAST_MS,
	signOutFailedMessage,
} from "@/src/lib/offline/online";
import type { Viewer } from "@/src/lib/use-viewer";
import { OrgSubmenu } from "./org-switcher";

function menuSections(isAdmin: boolean): UserMenuItem<string>[][] {
	const account: UserMenuItem<string>[] = [
		{ href: "/pricing", icon: Sparkles, label: "Get Pro", strong: true },
		{ href: "/advertise", icon: Megaphone, label: "Advertise" },
		{ href: "/account/referrals", icon: Gift, label: "Invite friends" },
		{ href: "/account", icon: Settings, label: "Account settings" },
	];
	if (isAdmin) {
		account.push({ href: "/admin", icon: Shield, label: "Admin" });
	}
	return [
		[
			{ href: "/library", icon: BookMarked, label: "Saved" },
			{ href: "/cart", icon: Layers, label: "Stack" },
			{ href: "/ai", icon: MessageSquare, label: "AI chat" },
			{
				href: "/portfolio",
				icon: BriefcaseBusiness,
				label: "Builder portfolio",
			},
		],
		account,
		updateNightToolLinks(process.env.NEXT_PUBLIC_DOCS_URL),
	];
}

/**
 * How the menu is opened: the small picture of the admin header, the account
 * chip at the foot of the rail, or the "You" tab of the phone bar.
 */
export type AccountMenuVariant = "avatar" | "chip" | "tab";

const TRIGGER: Record<AccountMenuVariant, string> = {
	avatar:
		"flex size-9 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring",
	chip: "flex w-fit cursor-pointer items-center gap-3 rounded-full p-1.5 text-left xl:w-full xl:p-2 outline-none transition-colors hover:bg-frame focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-frame",
	tab: "flex w-full cursor-pointer flex-col items-center gap-1 rounded-xl py-1 text-foreground/45 outline-none transition-colors duration-150 [-webkit-tap-highlight-color:transparent] hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:text-foreground",
};

function TriggerFace({
	user,
	variant,
}: {
	user: Viewer;
	variant: AccountMenuVariant;
}) {
	if (variant === "chip") {
		return (
			<>
				<UserAvatar
					className="size-10 shrink-0"
					image={user.image}
					name={user.name}
				/>
				<span className="hidden min-w-0 flex-1 xl:block">
					<span className="block truncate font-semibold text-[15px] text-foreground leading-5">
						{user.name || "Your account"}
					</span>
					<span className="block truncate text-[13.5px] text-foreground/50 leading-5">
						{user.username ? `@${user.username}` : "Account and settings"}
					</span>
				</span>
				<Ellipsis
					aria-hidden="true"
					className="hidden size-[18px] shrink-0 text-foreground/60 xl:mr-1 xl:block"
				/>
			</>
		);
	}
	if (variant === "tab") {
		return (
			<>
				<UserAvatar className="size-5" image={user.image} name={user.name} />
				<span className="font-medium text-[10px]">You</span>
			</>
		);
	}
	return <UserAvatar image={user.image} name={user.name} />;
}

/** The account menu of a signed-in person, behind the trigger of one place. */
export function AccountMenu({
	user,
	variant = "avatar",
}: {
	user: Viewer;
	variant?: AccountMenuVariant;
}) {
	const router = useRouter();

	const handleSignOut = async () => {
		// Pages and data kept for offline use belong to this visitor: they are
		// deleted before the sign-out request and again after it.
		await purgeUserData();
		const outcome = { signedOut: false };
		try {
			await authClient.signOut({
				fetchOptions: {
					onSuccess: async () => {
						outcome.signedOut = true;
						await purgeUserData();
						router.push("/");
					},
				},
			});
		} catch {
			// The request did not reach the server: said below.
		}
		if (!outcome.signedOut) {
			// On a shared device the visitor must know the session is still there,
			// so the message stays long enough to be read.
			toast.error(signOutFailedMessage(), {
				duration: SIGN_OUT_FAILED_TOAST_MS,
				id: "un-sign-out-failed",
			});
		}
	};

	const role = user.role ?? "user";
	const isAdmin = role === "admin" || role === "editor";

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				aria-label={variant === "tab" ? undefined : "Your account"}
				className={TRIGGER[variant]}
			>
				<TriggerFace user={user} variant={variant} />
			</DropdownMenuTrigger>
			<UserMenuContent
				afterProfile={<OrgSubmenu />}
				align={variant === "chip" ? "start" : "end"}
				linkProps={(href) => ({ render: <Link href={href} /> })}
				onSignOut={handleSignOut}
				profileHref="/profile"
				sections={menuSections(isAdmin)}
				side={variant === "avatar" ? undefined : "top"}
				user={user}
			/>
		</DropdownMenu>
	);
}

/** The corner of the admin header: the account menu, or the way in. */
export default function UserMenu() {
	const { data: session, isPending } = authClient.useSession();
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		setMounted(true);
	}, []);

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

	return <AccountMenu user={session.user as Viewer} />;
}
