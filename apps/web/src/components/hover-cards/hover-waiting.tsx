"use client";

import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";

/** The shape of a hover card while its answer is on the way. */
export function HoverWaiting() {
	return (
		<ContentSkeleton label="Loading the profile">
			<div className="size-14 rounded-full bg-frame" />
			<p className="mt-3 font-semibold text-[16px] leading-tight">
				Name of them
			</p>
			<p className="text-[14px]">@handle</p>
			<p className="mt-2 text-[14px] leading-snug">
				A line or two about who they are, what they make and what they share
				here.
			</p>
		</ContentSkeleton>
	);
}
