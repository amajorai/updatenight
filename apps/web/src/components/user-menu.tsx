"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import {
	DropDrawer,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { Skeleton } from "@updatenight/ui/components/skeleton";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import {
	UserMenuContent,
	type UserMenuItem,
	updateNightToolLinks,
} from "@updatenight/ui/components/user-menu-content";
import { cn } from "@updatenight/ui/lib/utils";
import {
	BarChart3,
	BookMarked,
	BookOpen,
	Bot,
	Building2,
	Ellipsis,
	Gift,
	Keyboard,
	ListTodo,
	Mail,
	Megaphone,
	MessageSquare,
	PackagePlus,
	Settings,
	Shield,
	Sparkles,
	User,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ONBOARD_AGENT_LABEL } from "@/src/components/agent-onboarding/agent-onboarding-button";
import { useUnreadMessages } from "@/src/components/messages/use-unread-messages";
import { useNewAnswers } from "@/src/components/requests/use-request-count";
import { ShortcutHint } from "@/src/components/shortcuts/shortcut-keys";
import { SignInLink } from "@/src/components/sign-in-link";
import { accountIdentity, signOutLabel } from "@/src/lib/account-identity";
import { ADS_ENABLED } from "@/src/lib/ads-flag";
import { openAgentOnboarding } from "@/src/lib/agent-onboarding-events";
import { signOutWithAlerts } from "@/src/lib/alerts";
import { authClient } from "@/src/lib/auth-client";
import { resetItemReactions } from "@/src/lib/item-reactions";
import { resetItemSaves } from "@/src/lib/item-saves";
import { forgetLiveState } from "@/src/lib/live-state";
import { placeName } from "@/src/lib/names";
import { purgeUserData } from "@/src/lib/offline/messages";
import {
	SIGN_OUT_FAILED_TOAST_MS,
	signOutFailedMessage,
} from "@/src/lib/offline/online";
import { resetSavedLookup } from "@/src/lib/saved-lookup";
import { shortcuts } from "@/src/lib/shortcuts/engine";
import { shortcutOf, shortcutTo } from "@/src/lib/shortcuts/list";
import { useShortcuts } from "@/src/lib/shortcuts/use-shortcuts";
import { DOCS_URL } from "@/src/lib/site";
import type { Viewer } from "@/src/lib/use-viewer";

/**
 * How the menu is opened: the small picture of the admin header, the account
 * chip at the foot of the rail, or the "You" tab of the phone bar.
 */
export type AccountMenuVariant = "avatar" | "chip" | "tab";

const SHORTCUTS_LABEL = shortcutOf("help").label;

/** The keys of a row, if it has any. */
function rowHint({ href, label }: { href?: string; label: string }) {
	const id = label === SHORTCUTS_LABEL ? "help" : shortcutTo(href ?? "");
	return id && <ShortcutHint className="ml-auto pl-3" id={id} />;
}

/**
 * The rows of the menu in one place. A row that the navigation of that place
 * already shows is left out: the rail has Saved, the phone has Docs under
 * Browse, and the chat button sits on every page but the admin, whose header
 * has neither the rail nor the chat button. The rail has no Profile and no
 * Docs row of its own, so its menu (the chip) has both; the other two menus
 * open on a profile row with the person's picture and name.
 * "Onboard your agent" opens its dialog from here in every place: the menu is
 * its home for a signed-in person. "Advertise" shows only while the
 * advertising plans are on (ads-flag), "Messages" only while direct messages
 * are on: `unreadMessages` is null until then. "Your requests" shows once the
 * person asked for a tool: `newAnswers` is null until then. The phone's menu
 * has no row for the keyboard shortcuts.
 */
export function menuSections(
	isAdmin: boolean,
	variant: AccountMenuVariant,
	ads = ADS_ENABLED,
	unreadMessages: number | null = null,
	newAnswers: number | null = null
): UserMenuItem<string>[][] {
	const own: UserMenuItem<string>[] = [];
	if (variant === "chip") {
		own.push({ href: "/profile", icon: User, label: placeName("/profile") });
	} else {
		own.push({
			href: "/library",
			icon: BookMarked,
			label: placeName("/library"),
		});
	}
	if (variant === "avatar") {
		own.push({ href: "/ai", icon: MessageSquare, label: "AI chat" });
	}
	if (unreadMessages !== null) {
		own.push({
			badge: unreadMessages,
			href: "/messages",
			icon: Mail,
			label: placeName("/messages"),
		});
	}
	// Your page (Profile) holds your projects too, so there is no row of its
	// own for them.
	own.push(
		{ href: "/profile?tab=todos", icon: ListTodo, label: "Your todos" },
		// The views, likes and followers of your posts and your profile.
		{ href: "/insights", icon: BarChart3, label: placeName("/insights") },
		{
			href: "/settings/organizations",
			icon: Building2,
			label: placeName("/settings/organizations"),
		},
		...(newAnswers === null
			? []
			: [
					{
						badge: newAnswers,
						badgeWord: "new",
						href: "/account/requests",
						icon: PackagePlus,
						label: placeName("/account/requests"),
					},
				]),
		// The page is called Account, so its row is too; the gear stays.
		{ href: "/account", icon: Settings, label: placeName("/account") }
	);
	if (isAdmin && variant !== "avatar") {
		own.push({ href: "/admin", icon: Shield, label: "Admin" });
	}
	return [
		own,
		[
			{ href: "/pricing", icon: Sparkles, label: "Get Pro", strong: true },
			...(ads
				? [{ href: "/advertise", icon: Megaphone, label: "Advertise" }]
				: []),
			{
				href: "/account/referrals",
				icon: Gift,
				label: placeName("/account/referrals"),
			},
		],
		[
			{ icon: Bot, label: ONBOARD_AGENT_LABEL, onSelect: openAgentOnboarding },
			// The CLI, MCP and skill rows are docs pages, which are pages of this
			// app, so like the Docs row they open in the same tab.
			...updateNightToolLinks(DOCS_URL),
			...(variant === "tab"
				? []
				: [
						{ href: DOCS_URL, icon: BookOpen, label: "Docs" },
						{
							icon: Keyboard,
							label: SHORTCUTS_LABEL,
							onSelect: () => shortcuts.run("help"),
						},
					]),
		],
	];
}

/** Lifts the phone menu over the Home button, which rises above the bar. */
const PHONE_MENU_GAP = 40;

const TRIGGER: Record<AccountMenuVariant, string> = {
	avatar:
		"relative flex size-9 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring",
	// The closed rail shows the picture alone, in a 48px circle; the name and
	// the dots beside it come in with the open rail (`rail-label`).
	chip: "relative flex w-full cursor-pointer items-center rounded-full p-1 text-left outline-none transition-colors hover:bg-frame focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-frame",
	tab: "relative flex w-full cursor-pointer flex-col items-center gap-1 rounded-xl py-1 text-foreground/75 outline-none transition-colors duration-150 [-webkit-tap-highlight-color:transparent] hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:text-foreground",
};

/** Where the dot of something new sits on the picture of each trigger. */
const DOT: Record<AccountMenuVariant, string> = {
	avatar: "top-0.5 right-0.5",
	chip: "top-1 left-9",
	tab: "top-0.5 left-1/2 ml-2",
};

/** What is new behind the menu, in words; null while nothing is. */
function newsWords(
	unreadMessages: number | null,
	newAnswers: number | null
): string | null {
	const words = [
		unreadMessages ? "unread messages" : "",
		newAnswers ? "answers to your requests" : "",
	].filter(Boolean);
	return words.length > 0 ? words.join(", ") : null;
}

function NewDot({
	variant,
	words,
}: {
	variant: AccountMenuVariant;
	words: string;
}) {
	return (
		<span
			className={cn(
				"absolute size-2.5 rounded-full bg-red-500 ring-2 ring-background",
				DOT[variant]
			)}
		>
			<span className="sr-only">{words}</span>
		</span>
	);
}

function TriggerFace({
	user,
	variant,
}: {
	user: Viewer;
	variant: AccountMenuVariant;
}) {
	if (variant === "chip") {
		const { note, title } = accountIdentity(user);
		return (
			<>
				<UserAvatar
					className="size-10 shrink-0"
					image={user.image}
					name={user.name}
				/>
				<span className="rail-label block min-w-0 flex-1 pl-2.5 [--i:8]">
					<span className="block truncate font-semibold text-[15px] text-foreground leading-5">
						{title}
					</span>
					{note && (
						<span className="block truncate text-[13.5px] text-foreground/60 leading-5">
							{note}
						</span>
					)}
				</span>
				<Ellipsis
					aria-hidden="true"
					className="rail-label mr-2.5 ml-2 size-[18px] shrink-0 text-foreground [--i:8]"
				/>
			</>
		);
	}
	if (variant === "tab") {
		return (
			<>
				<UserAvatar className="size-6" image={user.image} name={user.name} />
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
	const unreadMessages = useUnreadMessages();
	const newAnswers = useNewAnswers();
	// The other pages are the rail's (use-go-shortcuts.ts); only the menu knows
	// whether direct messages are on.
	useShortcuts({
		"go.messages":
			unreadMessages !== null &&
			variant !== "avatar" &&
			(() => router.push("/messages")),
	});

	const handleSignOut = async () => {
		// Pages and data kept for offline use belong to this visitor: they are
		// deleted before the sign-out request and again after it.
		await purgeUserData();
		const outcome = { signedOut: false };
		try {
			// This browser also stops getting the member's alerts.
			await signOutWithAlerts(async () => {
				await authClient.signOut({
					fetchOptions: {
						onSuccess: async () => {
							outcome.signedOut = true;
							// Likes, saves and joins of this visitor are not the next one's.
							forgetLiveState();
							resetItemReactions();
							resetItemSaves();
							resetSavedLookup();
							await purgeUserData();
						},
					},
				});
				return outcome.signedOut;
			});
		} catch {
			// The request did not reach the server: said below.
		}
		if (outcome.signedOut) {
			// A full load: the router keeps the pages of this account and would
			// show them again on Back.
			window.location.assign("/");
		} else {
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

	const words = newsWords(unreadMessages, newAnswers);
	const triggerLabel = words ? `Account menu, ${words}` : "Account menu";

	return (
		<DropDrawer>
			<DropDrawerTrigger
				aria-label={variant === "tab" ? undefined : triggerLabel}
				className={TRIGGER[variant]}
			>
				<TriggerFace user={user} variant={variant} />
				{words && <NewDot variant={variant} words={words} />}
			</DropDrawerTrigger>
			<UserMenuContent
				align={variant === "chip" ? "start" : "end"}
				linkProps={(href) => ({ render: <Link href={href} /> })}
				onSignOut={handleSignOut}
				// The chip already shows who is signed in, right under the menu: no
				// second copy on top of it. Its Profile link is a row of the menu.
				profileHref={variant === "chip" ? undefined : "/profile"}
				rowHint={rowHint}
				sections={menuSections(
					isAdmin,
					variant,
					ADS_ENABLED,
					unreadMessages,
					newAnswers
				)}
				side={variant === "avatar" ? undefined : "top"}
				// The round Home button of the phone bar stands higher than the tabs:
				// the menu of the "You" tab opens clear of it.
				sideOffset={variant === "tab" ? PHONE_MENU_GAP : undefined}
				signOutLabel={signOutLabel(user)}
				user={{ ...user, handle: user.username }}
			/>
		</DropDrawer>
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
		return <SignInLink className={buttonVariants({ size: "sm" })} />;
	}

	return <AccountMenu user={session.user as Viewer} />;
}
