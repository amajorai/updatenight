"use client";

import type { ReplySort } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";
import { SlidingTabs } from "@/src/components/motion/sliding-tabs";
import { REPLIES_ID, sortedHref } from "./thread-model";

/**
 * The row between a post (or a story, or an entry) and its replies:
 * "Replies" with the count of every reply under it, and Top / Newest at the
 * right once there are two direct replies to order. No line: the space and
 * this row separate the post from its replies.
 */
export function RepliesHeading({
	action,
	className,
	count,
	onChoose,
	path,
	showSort,
	sort,
}: {
	/** What the post's author gets here: the way to its activity. */
	action?: ReactNode;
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
			{(action || showSort) && (
				<div className="flex items-center gap-3">
					{action}
					{showSort && (
						<SlidingTabs
							active={sort}
							label="Sort the replies"
							onChoose={(value) =>
								onChoose(value === "newest" ? "newest" : "top")
							}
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
			)}
		</div>
	);
}
