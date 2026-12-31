"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { RollingCount } from "@/src/components/motion/rolling-count";
import type { Reactions } from "./use-post-reactions";
import { WhoReacted } from "./who-reacted";

const CHIP =
	"h-7 gap-1.5 px-2.5 text-[13px] pointer-coarse:h-11 pointer-coarse:px-3.5 pointer-coarse:text-[14px]";

function chipLabel(emoji: string, count: number): string {
	return `${emoji} ${count} ${count === 1 ? "reaction" : "reactions"}`;
}

/**
 * The reactions under a post, each with its count, in the order they came.
 * A press adds the viewer's own or takes it back. Nothing while there is none.
 */
export function ReactionChips({
	className,
	reactions,
}: {
	className?: string;
	reactions: Reactions | null;
}) {
	const still = useReducedMotion();
	if (!reactions || reactions.list.length === 0) {
		return null;
	}
	const { list, postId, toggle } = reactions;
	return (
		<div
			className={cn("mt-1.5 flex flex-wrap items-center gap-1.5", className)}
		>
			<AnimatePresence initial={false}>
				{list.map(({ count, emoji, mine }) => (
					<motion.button
						animate={{ opacity: 1, scale: 1 }}
						aria-label={chipLabel(emoji, count)}
						aria-pressed={mine}
						className={cn(
							buttonVariants({ size: "sm", variant: "ghost" }),
							CHIP,
							mine
								? "border-primary/40 bg-primary/10 text-foreground hover:bg-primary/15 dark:hover:bg-primary/15"
								: "bg-frame text-foreground/75 hover:bg-frame-hover dark:hover:bg-frame-hover"
						)}
						initial={still ? false : { opacity: 0, scale: 0.6 }}
						key={emoji}
						onClick={() => toggle(emoji)}
						type="button"
					>
						<span aria-hidden="true" className="text-[15px] leading-none">
							{emoji}
						</span>
						<RollingCount value={count} />
					</motion.button>
				))}
			</AnimatePresence>
			<WhoReacted postId={postId} />
		</div>
	);
}
