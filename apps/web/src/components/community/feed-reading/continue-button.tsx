"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { ArrowDown, X } from "lucide-react";
import type { ReadingOffer } from "@/src/lib/feed-reading/offer-store";
import { PILL_MOTION } from "@/src/lib/new-posts-place";

const PART =
	"inline-flex min-h-11 items-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/** Back to the post where the reader stopped, with an X that puts it away. */
export function ContinueButton({
	offer: { busy, onClose, onGo },
}: {
	offer: ReadingOffer;
}) {
	return (
		<div
			className={cn(
				"pointer-events-auto inline-flex items-center whitespace-nowrap rounded-full bg-foreground font-medium text-[13.5px] text-background shadow-black/15 shadow-lg",
				PILL_MOTION
			)}
			data-continue-reading=""
		>
			<button
				aria-busy={busy}
				className={cn(
					PART,
					"gap-2 rounded-l-full pr-1 pl-3 aria-busy:opacity-80"
				)}
				onClick={() => {
					if (!busy) {
						onGo();
					}
				}}
				type="button"
			>
				<ArrowDown aria-hidden="true" className="size-4 shrink-0" />
				Continue where you left off
			</button>
			<button
				aria-label="Close"
				className={cn(PART, "w-11 justify-center rounded-r-full")}
				onClick={onClose}
				type="button"
			>
				<X aria-hidden="true" className="size-4" />
			</button>
		</div>
	);
}
