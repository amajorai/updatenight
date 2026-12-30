"use client";

import type { ConversationDetail } from "@updatenight/types";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { MessageCircleOff } from "lucide-react";
import { useRef } from "react";
import { EmptyState } from "@/src/components/community/empty-state";
import { ReplyDock } from "@/src/components/community/thread/reply-dock";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { BOX_PATHS, endsRun } from "@/src/lib/messages";
import { ConversationFoot } from "./conversation-foot";
import { ConversationHead } from "./conversation-head";
import { MessageRow, UnsentRow } from "./message-row";
import { useConversation } from "./use-conversation";
import { useStickToEnd } from "./use-stick-to-end";

/** One conversation: who it is with, the messages, and the field to write. */
export function ConversationView({ initial }: { initial: ConversationDetail }) {
	const chat = useConversation(initial);
	const { shown, unsent } = chat;
	const { messages, person } = shown;
	const { confirm, dialog } = useConfirm();
	const box = useRef<HTMLDivElement>(null);
	const { keepPlace, toEnd } = useStickToEnd(box, {
		count: messages.length + unsent.length,
		firstId: messages[0]?.id,
	});

	async function askBlock() {
		const sure = await confirm({
			actionLabel: "Block",
			description:
				"Neither of you can message the other, and the conversation leaves your list. They are not told. You can unblock them here or on your account page.",
			destructive: true,
			title: `Block ${person.name}?`,
		});
		if (sure) {
			await chat.block();
		}
	}

	async function askDelete() {
		const sure = await confirm({
			actionLabel: "Delete",
			description: `It is deleted for you. ${person.name} can still see it and is not told.`,
			destructive: true,
			title: "Delete this conversation?",
		});
		if (sure) {
			await chat.removeConversation();
		}
	}

	async function askDeleteMessage(id: string) {
		const sure = await confirm({
			actionLabel: "Delete for you",
			description: `${person.name} can still see it.`,
			destructive: true,
			title: "Delete this message?",
		});
		if (sure) {
			await chat.removeMessage(id);
		}
	}

	if (chat.gone) {
		return (
			<EmptyState
				actionHref={BOX_PATHS.messages}
				actionLabel="Open messages"
				description="It was removed, or the other account is gone."
				icon={MessageCircleOff}
				title="This conversation is not here anymore"
			/>
		);
	}

	return (
		// Below lg the field rests on the line it sticks to (reply-dock.tsx), not
		// above the page's own bottom room: the Ask button stands above that line.
		// A short conversation fills the screen down to it, for the same reason:
		// 100dvh less the page's top room (32px) and that line (100px).
		<div
			className="max-lg:-mb-7 max-lg:flex max-lg:min-h-[calc(100dvh-132px)] max-lg:flex-col"
			ref={box}
		>
			<ConversationHead
				onBlock={askBlock}
				onDelete={askDelete}
				onUnblock={chat.unblock}
				shown={shown}
			/>
			{/* Below lg the last message ends above the Ask button. */}
			<div className="flex flex-col justify-end max-lg:flex-1 max-lg:pb-12 lg:min-h-[50dvh]">
				{shown.hasOlder && messages.length > 0 && (
					<button
						className={`${SECONDARY_ACTION} mb-6 self-center`}
						disabled={chat.loadingOlder}
						onClick={() => chat.loadOlder(keepPlace)}
						type="button"
					>
						{chat.loadingOlder ? "Loading…" : "Load earlier messages"}
					</button>
				)}
				{messages.length + unsent.length === 0 && (
					<p className="mb-6 text-center text-[14px] text-foreground/60">
						No messages here.
					</p>
				)}
				<div aria-label={`Messages with ${person.name}`} role="log">
					<ol>
						{messages.map((message, at) => (
							<MessageRow
								conversationId={shown.id}
								key={message.id}
								message={message}
								name={person.name}
								onDelete={() => askDeleteMessage(message.id)}
								showTime={endsRun(message, messages[at + 1])}
							/>
						))}
						{unsent.map((item) => (
							<UnsentRow
								item={item}
								key={item.clientId}
								onDiscard={() => chat.discard(item)}
								onSendAgain={() => chat.sendAgain(item)}
							/>
						))}
					</ol>
				</div>
			</div>
			<ReplyDock id="messages">
				<ConversationFoot
					chat={chat}
					onBlock={askBlock}
					onDelete={askDelete}
					onSend={(body) => {
						toEnd();
						chat.send(body);
					}}
				/>
			</ReplyDock>
			{dialog}
		</div>
	);
}
