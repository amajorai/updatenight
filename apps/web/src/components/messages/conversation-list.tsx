"use client";

import type {
	ConversationSummary,
	ConversationList as Conversations,
	MessageBox,
} from "@updatenight/types";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import { Inbox, Mail } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/src/components/community/empty-state";
import { PullToRefresh } from "@/src/components/community/feed-live/pull-to-refresh";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { apiGet } from "@/src/lib/api";
import { useLiveState } from "@/src/lib/live-state";
import {
	conversationPath,
	listApiPath,
	mergeList,
	messageError,
} from "@/src/lib/messages";
import { ConversationsSlide } from "./conversations-slide";
import { conversationLists } from "./message-state";
import { usePoll } from "./use-poll";

const EVERY_MS = 20_000;
const UNREAD_MAX = 99;

function lastLine({ last, waiting }: ConversationSummary): string {
	if (waiting) {
		return `Request sent${last ? `: ${last.text}` : ""}`;
	}
	if (!last) {
		return "Message deleted";
	}
	return last.mine ? `You: ${last.text}` : last.text;
}

function ConversationRow({ item }: { item: ConversationSummary }) {
	const { id, lastAt, person, unread } = item;
	return (
		<li>
			<Link
				className="-mx-3 flex items-center gap-3 rounded-2xl px-3 py-3 outline-none transition-colors hover:bg-frame focus-visible:ring-2 focus-visible:ring-ring"
				data-key-row=""
				href={conversationPath(id)}
				prefetch={false}
			>
				<UserAvatar
					className="size-11 shrink-0"
					image={person.image}
					name={person.name}
				/>
				<span className="min-w-0 flex-1">
					<span className="flex items-baseline gap-2">
						<span className="min-w-0 truncate font-medium text-[15px] text-foreground">
							{person.name}
						</span>
						{person.handle && (
							<span className="min-w-0 truncate text-[13px] text-foreground/60 max-sm:hidden">
								@{person.handle}
							</span>
						)}
						<LocalTime
							className="ml-auto shrink-0 text-[12.5px] text-foreground/60 tabular-nums"
							format="shortDateTime"
							value={lastAt}
						/>
					</span>
					<span className="mt-0.5 flex items-center gap-2">
						<span
							className={cn(
								"min-w-0 flex-1 truncate text-[14px]",
								unread > 0
									? "font-medium text-foreground"
									: "text-foreground/60"
							)}
						>
							{lastLine(item)}
						</span>
						{unread > 0 && (
							<span className="shrink-0 rounded-full bg-foreground px-2 py-0.5 font-medium text-[12px] text-background tabular-nums">
								{unread > UNREAD_MAX ? `${UNREAD_MAX}+` : unread}
								<span className="sr-only"> unread</span>
							</span>
						)}
					</span>
				</span>
			</Link>
		</li>
	);
}

/** What an empty list says. */
function NoConversations({ box }: { box: MessageBox }) {
	return box === "requests" ? (
		<EmptyState
			actionHref="/messages"
			actionLabel="Open messages"
			description="A first message from somebody you don't follow waits here until you accept it."
			icon={Inbox}
			title="No requests"
		/>
	) : (
		<EmptyState
			actionHref="/talent"
			actionLabel="Find people"
			description="Open somebody's profile and press Message to write to them."
			icon={Mail}
			title="No messages yet"
		/>
	);
}

/** One list of conversations, the newest first, kept up to date in view. */
export function ConversationList({
	box,
	initial,
}: {
	box: MessageBox;
	initial: Conversations;
}) {
	const shown = useLiveState(conversationLists, box) ?? initial;
	const [loading, setLoading] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);

	const check = useCallback(async () => {
		const first = await apiGet<Conversations>(listApiPath(box));
		conversationLists.sync(
			box,
			mergeList(conversationLists.get(box) ?? initial, first)
		);
	}, [box, initial]);
	usePoll(check, EVERY_MS);

	async function loadMore() {
		setLoading(true);
		setFailure(null);
		try {
			const next = await apiGet<Conversations>(
				listApiPath(box, shown.nextBefore)
			);
			const now = conversationLists.get(box) ?? shown;
			const ids = new Set(now.items.map((item) => item.id));
			conversationLists.sync(box, {
				items: [...now.items, ...next.items.filter(({ id }) => !ids.has(id))],
				nextBefore: next.nextBefore,
			});
		} catch (error) {
			setFailure(messageError(error, "Could not load more. Try again."));
		} finally {
			setLoading(false);
		}
	}

	async function refresh() {
		try {
			await check();
		} catch (error) {
			toast.error(messageError(error, "Could not refresh. Try again."));
		}
	}

	return (
		<>
			<PullToRefresh onRefresh={refresh} what="your messages" />
			<ConversationsSlide box={box}>
				{shown.items.length === 0 ? (
					<NoConversations box={box} />
				) : (
					<ul className="space-y-0.5">
						{shown.items.map((item) => (
							<ConversationRow item={item} key={item.id} />
						))}
					</ul>
				)}
				{shown.nextBefore && (
					<div className="mt-6 flex flex-col items-center gap-2">
						<button
							className={SECONDARY_ACTION}
							disabled={loading}
							onClick={loadMore}
							type="button"
						>
							{loading ? "Loading…" : "Load more"}
						</button>
						{failure && (
							<p className="text-[13.5px] text-destructive" role="alert">
								{failure}
							</p>
						)}
					</div>
				)}
			</ConversationsSlide>
		</>
	);
}
