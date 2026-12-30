"use client";

import type { ConversationDetail } from "@updatenight/types";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerSeparator,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { ArrowLeft, Ban, MoreHorizontal, Trash2, User } from "lucide-react";
import Link from "next/link";
import { CARD_MENU_TRIGGER } from "@/src/components/card-feedback/card-feedback";
import { BOX_PATHS } from "@/src/lib/messages";

/** Who the conversation is with, the way back, and its menu. */
export function ConversationHead({
	onBlock,
	onDelete,
	onUnblock,
	shown,
}: {
	onBlock: () => void;
	onDelete: () => void;
	onUnblock: () => void;
	shown: ConversationDetail;
}) {
	const { blocked, person, request } = shown;
	const profile = person.handle
		? `/people/${encodeURIComponent(person.handle)}`
		: null;
	const who = (
		<>
			<UserAvatar
				className="size-9 shrink-0"
				image={person.image}
				name={person.name}
			/>
			<span className="min-w-0">
				<span className="block truncate font-medium text-[15px] text-foreground leading-tight">
					{person.name}
				</span>
				{person.handle && (
					<span className="block truncate text-[13px] text-foreground/60 leading-tight">
						@{person.handle}
					</span>
				)}
			</span>
		</>
	);
	const whoClass = "flex min-w-0 flex-1 items-center gap-3 rounded-xl";
	return (
		<header className="sticky top-0 z-20 -mx-2 mb-4 flex items-center gap-2 bg-background px-2 py-2">
			<Link
				aria-label={request ? "Back to requests" : "Back to messages"}
				className={CARD_MENU_TRIGGER}
				href={BOX_PATHS[request ? "requests" : "messages"]}
			>
				<ArrowLeft aria-hidden="true" className="size-[18px]" />
			</Link>
			<h1 className="flex min-w-0 flex-1">
				{profile ? (
					<Link
						className={`${whoClass} outline-none focus-visible:ring-2 focus-visible:ring-ring`}
						href={profile}
					>
						{who}
					</Link>
				) : (
					<span className={whoClass}>{who}</span>
				)}
			</h1>
			<DropDrawer>
				<DropDrawerTrigger
					aria-label="More for this conversation"
					className={CARD_MENU_TRIGGER}
				>
					<MoreHorizontal aria-hidden="true" className="size-[18px]" />
				</DropDrawerTrigger>
				<DropDrawerContent align="end" className="w-56">
					{profile && (
						<>
							<DropDrawerItem render={<Link href={profile} />}>
								<User aria-hidden="true" />
								Open profile
							</DropDrawerItem>
							<DropDrawerSeparator />
						</>
					)}
					{blocked ? (
						<DropDrawerItem onClick={onUnblock}>
							<Ban aria-hidden="true" />
							Unblock
						</DropDrawerItem>
					) : (
						<DropDrawerItem afterClose={onBlock} variant="destructive">
							<Ban aria-hidden="true" />
							Block
						</DropDrawerItem>
					)}
					<DropDrawerItem afterClose={onDelete} variant="destructive">
						<Trash2 aria-hidden="true" />
						Delete conversation
					</DropDrawerItem>
				</DropDrawerContent>
			</DropDrawer>
		</header>
	);
}
