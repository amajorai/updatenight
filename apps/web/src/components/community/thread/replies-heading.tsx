"use client";

import type { ReplySort } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { SlidingTabs } from "@/src/components/motion/sliding-tabs";
import { REPLIES_ID, sortedHref } from "./thread-model";

/**
 * The row between a post (or a story, or an entry) and its replies:
 * "Replies" with the count of every reply under it, and Top / Newest at the
 * right once there are two direct replies to order. No line: the space and
 * this row separate the post from its replies.
 */
export function RepliesHeading({
	className,
	count,
	onChoose,
	path,
	showSort,
	sort,
}: {
	className?: string;
	count: number;
	onChoose: (sort: ReplySort) => void;
	/** The page's address without the sort, for the switch's links. */
	path: string;
	showSort: boolean;
	sort: ReplySort;
}) {
	return (
		<div
			className={cn(
				"mt-6 mb-5 flex min-h-10 items-center justify-between gap-3 max-[768px]:mt-5 max-[768px]:mb-4",
				className
			)}
		>
			<h2
				className="flex items-baseline gap-2 font-medium text-[15px] text-foreground tracking-[-0.01em]"
				id={`${REPLIES_ID}-title`}
			>
				Replies
				{count > 0 && (
					<span className="text-foreground/40 tabular-nums">
						{count.toLocaleString("en-SG")}
					</span>
				)}
			</h2>
			{showSort && (
				<SlidingTabs
					active={sort}
					label="Sort the replies"
					onChoose={(value) => onChoose(value === "newest" ? "newest" : "top")}
					tabs={[
						{ href: sortedHref(path, "top"), label: "Top", value: "top" },
						{
							href: sortedHref(path, "newest"),
							label: "Newest",
							value: "newest",
						},
					]}
				/>
			)}
		</div>
	);
}
