"use client";

import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { ArrowUp } from "lucide-react";
import { newPostsLabel } from "@/src/lib/feed-live";
import type { NewPostsAuthor } from "./use-new-posts";

/**
 * The pill over the feed that says how many new posts wait above, with the
 * faces of their authors, as on X. Tapping it puts them on top and goes
 * there. It stays in view while the feed scrolls, below the notch, and is
 * gone while nothing is new.
 */
export function NewPostsPill({
	authors,
	busy,
	count,
	onShow,
}: {
	authors: NewPostsAuthor[];
	/** The posts are on their way: a second tap does nothing. */
	busy: boolean;
	count: number;
	onShow: () => void;
}) {
	return (
		<div
			aria-live="polite"
			className="pointer-events-none sticky z-30 flex h-0 justify-center"
			style={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
		>
			{count > 0 && (
				<button
					aria-busy={busy}
					className="pointer-events-auto inline-flex min-h-11 starting:-translate-y-2 items-center gap-2 rounded-full bg-foreground py-1.5 pr-4 pl-3 font-medium text-[13.5px] text-background starting:opacity-0 shadow-black/15 shadow-lg outline-none transition-[opacity,translate] duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 aria-busy:opacity-80 motion-reduce:transition-none"
					onClick={() => {
						if (!busy) {
							onShow();
						}
					}}
					type="button"
				>
					<ArrowUp aria-hidden="true" className="size-4" />
					{authors.length > 0 && (
						<span aria-hidden="true" className="flex -space-x-1.5">
							{authors.map((author) => (
								<UserAvatar
									className="size-6 ring-2 ring-foreground"
									key={author.handle}
									name={author.name || author.handle}
								/>
							))}
						</span>
					)}
					{newPostsLabel(count)}
				</button>
			)}
		</div>
	);
}
