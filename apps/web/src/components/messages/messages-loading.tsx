"use client";

import { MESSAGE_BOXES } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import {
	ContentSkeleton,
	Repeat,
} from "@/src/components/skeletons/content-skeleton";
import { PillsSample } from "@/src/components/skeletons/samples";
import { placeName } from "@/src/lib/names";

const ROWS = 8;
const TABS = MESSAGE_BOXES.map((box) =>
	box === "requests" ? "Requests" : "All messages"
);

/** The Messages page on its way: the heading, the tabs and a few rows. */
export function MessagesLoading() {
	return (
		<PageShell className="min-h-svh" width="narrow">
			<PageHeader title={placeName("/messages")} />
			<ContentSkeleton label="Loading your messages">
				<PillsSample className="mt-6 mb-5 flex gap-2" labels={TABS} />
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
		</PageShell>
	);
}

const BUBBLES = [
	{ id: "first", mine: false, words: "Hello, a short question" },
	{ id: "second", mine: true, words: "A first answer of some words" },
	{ id: "third", mine: false, words: "What they said after that, a bit more" },
	{ id: "fourth", mine: true, words: "The last words" },
] as const;

/** One conversation on its way: who it is with and the last messages. */
export function ConversationLoading() {
	return (
		<PageShell className="min-h-svh" width="narrow">
			<ContentSkeleton label="Loading the conversation">
				<div className="mb-4 flex items-center gap-2 py-2">
					<div className="size-9 shrink-0 rounded-full bg-frame" />
					<div className="size-9 shrink-0 rounded-full bg-frame" />
					<p className="font-medium text-[15px]">Name of a person</p>
				</div>
				<div className="flex min-h-[50dvh] flex-col justify-end gap-3">
					{BUBBLES.map(({ id, mine, words }) => (
						<div
							className={cn(
								"max-w-[80%] rounded-[20px] bg-frame px-4 py-2.5 text-[15px]",
								mine ? "self-end" : "self-start"
							)}
							key={id}
						>
							{words}
						</div>
					))}
				</div>
			</ContentSkeleton>
		</PageShell>
	);
}
