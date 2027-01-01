"use client";

import type { ReplyFilter } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";
import { PillSelect } from "@/src/components/composer/pill-select";
import { SlidingTabs } from "@/src/components/motion/sliding-tabs";
import { REPLIES_ID, type ReplyView, replyViewHref } from "./thread-model";

const FILTER_LABELS: Record<ReplyFilter, string> = {
	all: "All replies",
	author: "From the author",
	following: "People you follow",
};

/** Only the composer folds while its list is closed. */
const nothingToHold = () => undefined;

/**
 * The row between a post (or a story, or an entry) and its replies:
 * "Replies" with the count of every reply under it, and at the right which of
 * them to show and Top / Newest, once there are two direct replies. No line:
 * the space and this row separate the post from its replies.
 */
export function RepliesHeading({
	action,
	className,
	count,
	filters,
	onChoose,
	path,
	showControls,
	view,
}: {
	/** What the post's author gets here: the way to its activity. */
	action?: ReactNode;
	className?: string;
	count: number;
	/** The filters this thread and this reader have. */
	filters: ReplyFilter[];
	onChoose: (change: Partial<ReplyView>) => void;
	/** The page's address without the view, for the links of the switch. */
	path: string;
	showControls: boolean;
	view: ReplyView;
}) {
	return (
		<div
			className={cn(
				"mt-6 mb-5 flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-2 max-[768px]:mt-5 max-[768px]:mb-4",
				className
			)}
		>
			<h2
				className="flex items-baseline gap-2 font-medium text-[15px] text-foreground tracking-[-0.01em]"
				id={`${REPLIES_ID}-title`}
			>
				Replies
				{count > 0 && (
					<span className="text-foreground/60 tabular-nums">
						{count.toLocaleString("en-SG")}
					</span>
				)}
			</h2>
			{(action || showControls) && (
				<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
					{action}
					{showControls && filters.length > 1 && (
						<PillSelect
							choices={filters.map((value) => ({
								label: FILTER_LABELS[value],
								value,
							}))}
							label="Filter the replies"
							onHeldChange={nothingToHold}
							onValueChange={(value) =>
								onChoose({
									show: filters.find((one) => one === value) ?? "all",
								})
							}
							value={view.show}
						/>
					)}
					{showControls && (
						<SlidingTabs
							active={view.sort}
							label="Sort the replies"
							onChoose={(value) =>
								onChoose({ sort: value === "newest" ? "newest" : "top" })
							}
							tabs={[
								{
									href: replyViewHref(path, { ...view, sort: "top" }),
									label: "Top",
									value: "top",
								},
								{
									href: replyViewHref(path, { ...view, sort: "newest" }),
									label: "Newest",
									value: "newest",
								},
							]}
						/>
					)}
				</div>
			)}
		</div>
	);
}
