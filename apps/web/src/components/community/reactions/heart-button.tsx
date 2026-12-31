"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { SmilePlus } from "lucide-react";
import { useRef, useState } from "react";
import { EmojiPicker } from "@/src/components/emoji/emoji-picker";
import {
	LikeButton,
	POST_ACTION,
	type PostLike,
	QUIET,
} from "../thread/post-actions";
import { flyEmoji } from "./fly-emoji";
import { ReactionTray, type TrayFrom } from "./reaction-tray";
import { useHold } from "./use-hold";
import type { Reactions } from "./use-post-reactions";

/**
 * The heart of a post. A tap likes, always and at once. Where the author
 * allows reactions, holding it opens the tray of reactions, and the small
 * button beside it does the same for a keyboard, a screen reader and whoever
 * does not find the hold.
 */
export function HeartButton({
	like,
	reactions,
}: {
	like: PostLike;
	/** Null while the author has reactions off. */
	reactions: Reactions | null;
}) {
	return reactions ? (
		<HeldHeart like={like} reactions={reactions} />
	) : (
		<LikeButton like={like} />
	);
}

function HeldHeart({
	like,
	reactions,
}: {
	like: PostLike;
	reactions: Reactions;
}) {
	const heart = useRef<HTMLButtonElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const [tray, setTray] = useState<TrayFrom | null>(null);
	const [picking, setPicking] = useState(false);
	const { handlers, held } = useHold({
		onHold: () => setTray("hold"),
		onTap: like.toggle,
	});

	function fly(emoji: string, from: Element) {
		if (heart.current) {
			flyEmoji(emoji, from, heart.current);
		}
	}

	return (
		<>
			<LikeButton
				className="touch-manipulation [-webkit-touch-callout:none]"
				like={like}
				ref={heart}
				{...handlers}
			/>
			<button
				aria-expanded={tray !== null}
				aria-haspopup="dialog"
				aria-label="Add reaction"
				className={cn(
					buttonVariants({ size: "sm", variant: "ghost" }),
					POST_ACTION,
					QUIET
				)}
				onClick={() => setTray((open) => (open ? null : "button"))}
				ref={button}
				title="Add reaction"
				type="button"
			>
				<SmilePlus aria-hidden="true" className="size-4" />
			</button>
			<ReactionTray
				button={button}
				from={tray}
				heart={heart}
				isHeld={() => held.current}
				liked={like.liked}
				list={reactions.list}
				onClose={() => setTray(null)}
				onLike={like.toggle}
				onMore={() => setPicking(true)}
				onPick={(emoji, from) => {
					const mine = reactions.list.some(
						(one) => one.mine && one.emoji === emoji
					);
					if (!mine) {
						fly(emoji, from);
					}
					reactions.toggle(emoji);
				}}
			/>
			<EmojiPicker
				anchor={heart}
				finalFocus={heart}
				onOpenChange={setPicking}
				onPick={reactions.add}
				open={picking}
				side="top"
				title="Add a reaction"
			/>
		</>
	);
}
