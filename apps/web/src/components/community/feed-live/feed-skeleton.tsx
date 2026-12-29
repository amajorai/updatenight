"use client";

import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";
import { FEED_ROW, FEED_ROW_HEAD } from "../feed-row-classes";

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

/** One stand-in row: the photo, the name line, the words and the actions. */
function SampleRow({ row }: { row: (typeof SAMPLE_ROWS)[number] }) {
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

/** Stand-in feed rows, to put inside a skeleton. */
export function FeedSampleRows({ rows }: { rows: number }) {
	return (
		<div className="space-y-1">
			<Repeat count={rows}>
				{(index) => (
					<SampleRow
						key={index}
						row={SAMPLE_ROWS[index % SAMPLE_ROWS.length] ?? SAMPLE_ROWS[0]}
					/>
				)}
			</Repeat>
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
		<ContentSkeleton className={className} label={label}>
			<FeedSampleRows rows={rows} />
		</ContentSkeleton>
	);
}
