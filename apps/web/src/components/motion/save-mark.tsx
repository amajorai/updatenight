"use client";

import { BookmarkIcon } from "lucide-react";

/**
 * The bookmark of a save button. It fills when the thing is saved, and each
 * save the person makes here (`saves` goes up) squeezes it and lets it spring
 * back, as the heart does. One that loads already saved stays still.
 */
export function SaveMark({
	className,
	saved,
	saves,
}: {
	className?: string;
	saved: boolean;
	/** How many times it was saved since the page loaded. */
	saves: number;
}) {
	return (
		<span
			className="un-like-icon"
			data-pop={saved && saves > 0 ? "" : undefined}
			// A new key mounts it again, so the animation plays again.
			key={saves}
		>
			<BookmarkIcon
				aria-hidden="true"
				className={className}
				fill={saved ? "currentColor" : "none"}
			/>
		</span>
	);
}
