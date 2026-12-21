"use client";

import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import { cn } from "@updatenight/ui/lib/utils";
import { HoverBody } from "@/src/components/hover-cards/hover-bodies";
import { HoverPreview } from "@/src/components/hover-cards/hover-preview";

/**
 * The look of an @mention, the same in the editor and in a saved post: the
 * name on a soft fill, so it reads as one thing and not as typed words.
 */
export const MENTION_CHIP =
	"rounded-md bg-foreground/[0.07] px-1 py-px font-medium text-foreground outline-none transition-colors hover:bg-foreground/12 focus-visible:ring-2 focus-visible:ring-ring dark:bg-foreground/10 dark:hover:bg-foreground/16";

/**
 * An @mention in a post. With a mouse, resting on it opens the person's
 * card and a click opens their page. On a phone a tap opens the same card
 * as a drawer from the bottom, with View profile in it.
 */
export function MentionLink({
	className,
	handle,
	name,
}: {
	className?: string;
	handle: string;
	name: string;
}) {
	const phone = useIsPhone();
	const target = { handle, type: "person" } as const;
	// The data marks let a copy of a post paste back as a mention.
	return (
		<span data-mention={handle} data-mention-name={name}>
			{phone ? (
				<PopoverDrawer>
					<PopoverDrawerTrigger
						className={cn(MENTION_CHIP, "cursor-pointer", className)}
					>
						@{name}
					</PopoverDrawerTrigger>
					<PopoverDrawerContent aria-label={`About ${name}`}>
						<HoverBody target={target} />
					</PopoverDrawerContent>
				</PopoverDrawer>
			) : (
				<HoverPreview
					className={cn(MENTION_CHIP, className)}
					href={`/people/${handle}`}
					target={target}
				>
					@{name}
				</HoverPreview>
			)}
		</span>
	);
}
