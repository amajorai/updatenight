"use client";

import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";
import { TabSlide } from "@/src/components/motion/tab-slide";
import { StacksHeader } from "./stacks-header";
import { StacksSample } from "./stacks-sample";
import { YourStackSkeleton } from "./your-stack-skeleton";

const SUBTITLES = {
	all: "What well-known builders use, and the stacks people here share. Add a whole stack to yours in one go.",
	yours: "The tools you picked, ready to hand to your coding agent or share.",
};

/** The head of the Stacks pages and what the chosen of its two tabs shows. */
export function StacksTabs({
	children,
	current,
}: {
	children: ReactNode;
	current: "all" | "yours";
}) {
	const all = current === "all";
	return (
		<div data-swipe-tabs="">
			<StacksHeader
				current={current}
				subtitle={
					// As tall on both, so the tabs stay where they are on a phone.
					<span className="block max-sm:min-h-[3lh]">{SUBTITLES[current]}</span>
				}
			/>
			<TabSlide
				className={cn("mt-10", !all && "sm:mt-8")}
				name="stacks"
				peek={all ? <YourStackSkeleton /> : <StacksSample />}
				value={current}
			>
				{children}
			</TabSlide>
		</div>
	);
}
