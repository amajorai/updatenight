"use client";

import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";
import {
	type CardFeedback,
	MoreLikeThisNote,
} from "@/src/components/card-feedback/card-feedback";

/**
 * A catalog card with what goes under it: the line of facts of a gallery
 * card (the maker, the stars, the last change) and, for a few seconds after
 * "More like this", the note that says so in place of that line.
 */
export function EntryCardFrame({
	card,
	className,
	facts,
	feedback,
}: {
	card: ReactNode;
	className?: string;
	/** The line under a gallery card, or null where the card has none. */
	facts: ReactNode | null;
	feedback?: CardFeedback;
}) {
	const noting = Boolean(feedback?.noting);
	if (facts === null && !noting) {
		return card;
	}
	return (
		<div
			className={cn("flex flex-col", facts === null && "gap-1.5", className)}
		>
			{card}
			{noting && feedback ? (
				<div className={cn("flex min-w-0", facts !== null && "pt-1 pl-[46px]")}>
					<MoreLikeThisNote feedback={feedback} />
				</div>
			) : (
				<div className="flex min-w-0 items-center gap-2 pt-1 pl-[50px]">
					{facts}
				</div>
			)}
		</div>
	);
}
