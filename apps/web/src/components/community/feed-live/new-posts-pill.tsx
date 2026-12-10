"use client";

import type { CommunityPost } from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { ArrowUp } from "lucide-react";
import { useEffect, useRef } from "react";
import { newPostsLabel, pillAuthors } from "@/src/lib/feed-live";

/**
 * The pill over the feed that says how many new posts wait above, with the
 * faces of their authors. Tapping it puts them on top and goes there. It
 * stays in view while the feed scrolls, below the notch.
 */
export function NewPostsPill({
	onShow,
	posts,
}: {
	/** Put the waiting posts on top; `scroll` also goes to the top. */
	onShow: (scroll: boolean) => void;
	posts: CommunityPost[];
}) {
	const anchor = useRef<HTMLDivElement>(null);
	const show = useRef(onShow);
	const count = posts.length;

	useEffect(() => {
		show.current = onShow;
	}, [onShow]);

	// Someone who scrolls to the very top by hand gets the posts there.
	useEffect(() => {
		const area = anchor.current?.closest("main");
		if (!area || count === 0) {
			return;
		}
		const onScroll = () => {
			if (area.scrollTop <= 0) {
				show.current(false);
			}
		};
		area.addEventListener("scroll", onScroll, { passive: true });
		return () => area.removeEventListener("scroll", onScroll);
	}, [count]);

	return (
		<div
			aria-live="polite"
			className="pointer-events-none sticky z-30 flex h-0 justify-center"
			ref={anchor}
			style={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
		>
			{count > 0 && (
				<button
					className="pointer-events-auto inline-flex min-h-11 starting:-translate-y-2 items-center gap-2 rounded-full bg-foreground py-1.5 pr-4 pl-3 font-medium text-[13.5px] text-background starting:opacity-0 shadow-black/15 shadow-lg outline-none transition-[opacity,translate] duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none"
					onClick={() => onShow(true)}
					type="button"
				>
					<ArrowUp aria-hidden="true" className="size-4" />
					<span aria-hidden="true" className="flex -space-x-1.5">
						{pillAuthors(posts).map((author) => (
							<UserAvatar
								className="size-6 ring-2 ring-foreground"
								key={author.handle}
								name={author.name}
							/>
						))}
					</span>
					{newPostsLabel(count)}
				</button>
			)}
		</div>
	);
}
