"use client";

import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUp } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { createPortal } from "react-dom";
import { newPostsLabel } from "@/src/lib/feed-live";
import { useReadingOffer } from "@/src/lib/feed-reading/offer-store";
import { PILL_LAYER, PILL_MOTION } from "@/src/lib/new-posts-place";
import { scrollToListTop } from "@/src/lib/scroll-area";
import { ContinueButton } from "../feed-reading/continue-button";
import type { NewPostsAuthor } from "./use-new-posts";
import { usePillPlacement } from "./use-pill-placement";

interface PillProps {
	authors: NewPostsAuthor[];
	/** The posts are on their way: a second tap does nothing. */
	busy: boolean;
	count: number;
	onShow: () => void;
}

/** The pill itself: how many new posts wait above, with their authors' faces. */
function NewPostsPill({ authors, busy, count, onShow }: PillProps) {
	return (
		<button
			aria-busy={busy}
			className={cn(
				"pointer-events-auto inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full bg-foreground py-1.5 pr-4 pl-3 font-medium text-[13.5px] text-background shadow-black/15 shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 aria-busy:opacity-80",
				PILL_MOTION
			)}
			onClick={() => {
				if (!busy) {
					onShow();
				}
			}}
			type="button"
		>
			<ArrowUp aria-hidden="true" className="size-4 shrink-0" />
			{authors.length > 0 && (
				<span aria-hidden="true" className="flex shrink-0 -space-x-1.5">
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
	);
}

/**
 * The feed tabs (`children`) with the new posts pill, as on X. On phones
 * the pill is pinned to the top of the screen from the start. On wider
 * screens it sits right of the tabs while they are in view, clear of the
 * composer, and stays at the top of the feed once it scrolls. It is gone
 * while nothing is new and never moves the rows. Tapping it puts the new
 * posts on top and brings the tabs to the top of the view. While the feed
 * offers to go back to where the reader stopped, that button has the spot and
 * the pill waits: never both.
 */
export function TabsWithNewPosts({
	authors,
	busy,
	children,
	count,
	onShow,
}: Omit<PillProps, "onShow"> & {
	children: ReactNode;
	/** Loads the new posts; true once they are in the feed. */
	onShow: () => Promise<boolean>;
}) {
	const row = useRef<HTMLDivElement>(null);
	const placement = usePillPlacement(row);
	const show = async () => {
		if ((await onShow()) && row.current) {
			// A phone reader at the very top goes down to the feed too.
			scrollToListTop(row.current, { upOnly: placement !== "fixed" });
		}
	};
	const offer = useReadingOffer();
	const waiting = count > 0 && !offer;
	const pill = offer ? (
		<ContinueButton offer={offer} />
	) : (
		waiting && (
			<NewPostsPill authors={authors} busy={busy} count={count} onShow={show} />
		)
	);

	return (
		<>
			<div className="relative w-fit" ref={row}>
				{children}
				{placement === "beside" && (
					<div className="absolute inset-y-0 left-[calc(100%+16px)] flex w-max items-center">
						{pill}
					</div>
				)}
			</div>
			{placement === "pinned" && (
				<div
					className="pointer-events-none sticky z-30 flex h-0 justify-center"
					style={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
				>
					{pill}
				</div>
			)}
			{placement === "fixed" &&
				pill &&
				createPortal(
					// Over the banners, under sheets, drawers, menus and their scrims.
					<div
						className={cn(
							"pointer-events-none fixed inset-x-0 flex justify-center",
							PILL_LAYER
						)}
						style={{ top: "max(12px, calc(env(safe-area-inset-top) + 8px))" }}
					>
						{pill}
					</div>,
					document.body
				)}
			<p aria-live="polite" className="sr-only">
				{waiting ? newPostsLabel(count) : ""}
			</p>
		</>
	);
}
