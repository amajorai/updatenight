"use client";

import { cn } from "@updatenight/ui/lib/utils";
import type { CSSProperties } from "react";
import { Skeleton } from "skullet/react";
import { FEED_ROW, FEED_ROW_HEAD } from "../feed-news-card";

/**
 * The shapes of a usual feed row, one short and one longer. Skullet lays
 * them out unseen and draws only bars over them, so their words never show;
 * they hold no links, so nothing is fetched for them.
 */
const SAMPLE_ROWS = [
	{
		body: "Shipped the first version of the dashboard tonight. Charts load twice as fast and the empty states finally say something useful.",
		handle: "@builder",
		name: "Builder name",
	},
	{
		body: "Looking for feedback on onboarding. New people drop off at the second step, where we ask them to connect a repository before they have seen anything work. Would you move that step later?",
		handle: "@another",
		name: "Another builder",
	},
] as const;

/** The bars in the colour of the text, faint, as the rest of the feed's lines are. */
const FEED_SKELETON_THEME = {
	"--skullet-base": "color-mix(in oklab, var(--foreground) 8%, transparent)",
	"--skullet-highlight":
		"color-mix(in oklab, var(--foreground) 6%, transparent)",
} as CSSProperties;

/** One stand-in row: the photo, the name line, the words and the actions. */
function SkeletonRow({ row }: { row: (typeof SAMPLE_ROWS)[number] }) {
	return (
		<div className={FEED_ROW}>
			<span className="size-10 shrink-0 rounded-full bg-frame" />
			<div className="min-w-0 flex-1">
				<p className={FEED_ROW_HEAD}>
					<span className="font-semibold">{row.name}</span>
					<span className="text-[14px]">{row.handle}</span>
				</p>
				<p className="mt-1 text-[15px] leading-relaxed">{row.body}</p>
				<p className="mt-2.5 flex gap-5 text-[13px]">
					<span>Like 8</span>
					<span>Reply 2</span>
				</p>
			</div>
		</div>
	);
}

/**
 * Feed rows still on their way, drawn by Skullet in the shape of the rows
 * that replace them. Only `label` reaches screen readers; the rows under it
 * can be neither seen, read nor clicked.
 */
export function FeedSkeleton({
	className,
	label,
	rows,
}: {
	className?: string;
	/** Read to screen readers in the skeleton's place: "Loading more of the feed". */
	label: string;
	rows: number;
}) {
	return (
		<div className={cn("w-full", className)} style={FEED_SKELETON_THEME}>
			<Skeleton label={label} loading>
				<div aria-hidden="true" className="space-y-1" inert>
					{Array.from({ length: rows }, (_, index) => (
						<SkeletonRow
							// biome-ignore lint/suspicious/noArrayIndexKey: the rows are stand-ins that never move
							key={index}
							row={SAMPLE_ROWS[index % SAMPLE_ROWS.length] ?? SAMPLE_ROWS[0]}
						/>
					))}
				</div>
			</Skeleton>
		</div>
	);
}
