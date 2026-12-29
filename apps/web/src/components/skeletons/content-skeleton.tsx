"use client";

import { cn } from "@updatenight/ui/lib/utils";
import type { CSSProperties, ReactNode } from "react";
import { Skeleton, SkeletonBox } from "skullet/react";

/** The bars in the colour of the text, faint, as the site's quiet lines are. */
const SKELETON_THEME = {
	"--skullet-base": "color-mix(in oklab, var(--foreground) 8%, transparent)",
	"--skullet-highlight":
		"color-mix(in oklab, var(--foreground) 6%, transparent)",
} as CSSProperties;

/**
 * Content still on its way, drawn by Skullet in the shape of a sample laid
 * out with the classes of the real thing. The sample is measured unseen and
 * only bars are drawn over it: its words are never shown, read or clicked, so
 * write them at the usual length and put no links in it. Reduced motion holds
 * the bars still.
 */
export function ContentSkeleton({
	children,
	className,
	label,
}: {
	/** The sample, in the layout of what replaces it. */
	children: ReactNode;
	className?: string;
	/** Read to screen readers in the skeleton's place: "Loading the feed". */
	label: string;
}) {
	return (
		<div className={cn("w-full", className)} style={SKELETON_THEME}>
			<Skeleton label={label} loading>
				<div aria-hidden="true" inert>
					{children}
				</div>
			</Skeleton>
		</div>
	);
}

/** One plain block that fills its place, for a picture on its way. */
export function PictureSkeleton({ className }: { className?: string }) {
	return (
		<div aria-hidden="true" className={className} style={SKELETON_THEME}>
			<SkeletonBox height="100%" radius={0} width="100%" />
		</div>
	);
}

/** `count` copies of one sample, for a list or a grid. */
export function Repeat({
	children,
	count,
}: {
	children: (index: number) => ReactNode;
	count: number;
}) {
	return Array.from({ length: count }, (_, index) => children(index));
}
