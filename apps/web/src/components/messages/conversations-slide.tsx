"use client";

import type { MessageBox } from "@updatenight/types";
import type { ReactNode } from "react";
import { TabSlide } from "@/src/components/motion/tab-slide";
import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";

const ROWS = 8;

/** The first rows of a list of conversations while it is read. */
export function ConversationsSample() {
	return (
		<ContentSkeleton label="Loading your messages">
			<div className="space-y-0.5">
				<Repeat count={ROWS}>
					{(index) => (
						<div className="flex items-center gap-3 py-3" key={index}>
							<div className="size-11 shrink-0 rounded-full bg-frame" />
							<div className="min-w-0 flex-1">
								<p className="font-medium text-[15px]">Name of a person</p>
								<p className="mt-0.5 truncate text-[14px]">
									The first words of the last message
								</p>
							</div>
						</div>
					)}
				</Repeat>
			</div>
		</ContentSkeleton>
	);
}

/** One of the two lists of Messages, which slide with their tabs. */
export function ConversationsSlide({
	box,
	children,
}: {
	box: MessageBox;
	children: ReactNode;
}) {
	return (
		<TabSlide name="messages" peek={<ConversationsSample />} value={box}>
			{children}
		</TabSlide>
	);
}
