"use client";

import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import { cn } from "@updatenight/ui/lib/utils";
import type { SyntheticEvent } from "react";
import { HoverBody } from "@/src/components/hover-cards/hover-bodies";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";

/**
 * The look of an @mention, the same in the editor and in a saved post: the
 * name on a soft fill, so it reads as one thing and not as typed words.
 */
export const MENTION_CHIP =
	"rounded-md bg-foreground/[0.07] px-1 py-px font-medium text-foreground outline-none transition-colors hover:bg-foreground/12 focus-visible:ring-2 focus-visible:ring-ring dark:bg-foreground/10 dark:hover:bg-foreground/16";

/**
 * React hands a press in the card or the drawer to the post around the
 * mention too, which would open the post or like it.
 */
const keepFromPost = (event: SyntheticEvent) => event.stopPropagation();

/**
 * An @mention in a post. With a mouse, resting on it opens the person's
 * card and a click opens their page. On a phone a tap opens the same card
 * as a drawer from the bottom, with View profile in it.
 */
export function MentionLink({
	handle,
	name,
}: {
	handle: string;
	name: string;
}) {
	const phone = useIsPhone();
	const target = { handle, type: "person" } as const;
	// The data marks let a copy of a post paste back as a mention.
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: only keeps presses in the card from the post around it
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: only keeps presses in the card from the post around it
		// biome-ignore lint/a11y/useKeyWithClickEvents: only keeps presses in the card from the post around it
		<span
			data-mention={handle}
			data-mention-name={name}
			onClick={keepFromPost}
			onPointerUp={keepFromPost}
		>
			{phone ? (
				<PopoverDrawer>
					<PopoverDrawerTrigger className={cn(MENTION_CHIP, "cursor-pointer")}>
						@{name}
					</PopoverDrawerTrigger>
					<PopoverDrawerContent aria-label={`About ${name}`}>
						<HoverBody target={target} />
					</PopoverDrawerContent>
				</PopoverDrawer>
			) : (
				<HoverPreview
					className={MENTION_CHIP}
					href={`/people/${handle}`}
					target={target}
				>
					@{name}
				</HoverPreview>
			)}
		</span>
	);
}
