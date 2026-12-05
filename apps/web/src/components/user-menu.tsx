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
			<DropdownMenuTrigger className="flex size-9 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring">
				<UserAvatar image={session.user.image} name={session.user.name} />
			</DropdownMenuTrigger>
			<UserMenuContent
				afterProfile={<OrgSubmenu />}
				linkProps={(href) => ({ render: <Link href={href} /> })}
				onSignOut={handleSignOut}
				profileHref="/profile"
				sections={menuSections(isAdmin)}
				user={session.user}
			/>
		</DropdownMenu>
	);
}
