"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { usePathname } from "next/navigation";
import { PageShell } from "@/src/components/page-shell";
import { ContentSkeleton } from "@/src/components/skeletons/content-skeleton";
import { BOX_PATHS } from "@/src/lib/messages";
import { ConversationsSample, ConversationsSlide } from "./conversations-slide";
import { MessageTabs } from "./message-tabs";
import { MessagesHeader } from "./messages-header";

/** The Messages page on its way: the heading, the tabs and a few rows. */
export function MessagesLoading() {
	const box = usePathname() === BOX_PATHS.requests ? "requests" : "messages";
	return (
		<PageShell className="min-h-svh" width="narrow">
			<MessagesHeader />
			<div className="relative" data-swipe-tabs="">
				<MessageTabs box={box} />
				<ConversationsSlide box={box}>
					<ConversationsSample />
				</ConversationsSlide>
			</div>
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
