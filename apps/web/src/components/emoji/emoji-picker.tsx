"use client";

import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTitle,
} from "@updatenight/ui/components/popover-drawer";
import {
	useIsPhone,
	useMediaQuery,
} from "@updatenight/ui/hooks/use-media-query";
import { type ComponentProps, type ReactNode, useRef } from "react";
import { rememberEmoji } from "@/src/lib/emoji-memory";
import { EmojiPanel } from "./emoji-panel";

type ContentProps = ComponentProps<typeof PopoverDrawerContent>;

/**
 * The one emoji picker of the site: every emoji by group, with search, the
 * recently used ones and the skin tone. A popover from 640px up, and a bottom
 * drawer of half the screen on phones. It closes after a pick. Open it with a
 * `PopoverDrawerTrigger` as its child, or with `open` and an `anchor`.
 */
export function EmojiPicker({
	align = "start",
	anchor,
	children,
	finalFocus,
	onOpenChange,
	onOpenChangeComplete,
	onPick,
	open,
	side = "bottom",
	title = "Emoji",
}: {
	/** The trigger, when the picker has its own. */
	children?: ReactNode;
	onOpenChange: (open: boolean) => void;
	onOpenChangeComplete?: (open: boolean) => void;
	onPick: (emoji: string) => void;
	open: boolean;
	title?: string;
} & Pick<ContentProps, "align" | "anchor" | "finalFocus" | "side">) {
	const search = useRef<HTMLInputElement>(null);
	const panel = useRef<HTMLDivElement>(null);
	const phone = useIsPhone();
	const touch = useMediaQuery("(pointer: coarse)");
	// A finger gets the emoji first: the keyboard only comes up for the search.
	const first = touch ? panel : search;

	return (
		<PopoverDrawer
			onOpenChange={onOpenChange}
			onOpenChangeComplete={onOpenChangeComplete}
			open={open}
		>
			{children}
			<PopoverDrawerContent
				align={align}
				anchor={anchor}
				className="h-92 max-h-(--available-height) w-[21.5rem] gap-0 overflow-hidden rounded-2xl p-0"
				collisionPadding={8}
				drawerBare
				drawerClassName="gap-0"
				finalFocus={finalFocus}
				initialFocus={phone ? undefined : first}
				side={side}
				sideOffset={6}
			>
				<PopoverDrawerTitle className="sr-only">{title}</PopoverDrawerTitle>
				<EmojiPanel
					onPick={(emoji) => {
						rememberEmoji(emoji);
						onPick(emoji);
						onOpenChange(false);
					}}
					panel={panel}
					search={search}
				/>
			</PopoverDrawerContent>
		</PopoverDrawer>
	);
}
