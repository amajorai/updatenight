"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
	PANEL_ACTION,
	PANEL_ACTION_SOLID,
} from "@/src/components/gallery/gallery-classes";
import { ComposeBar } from "./compose-bar";
import type { Conversation } from "./use-conversation";

function Note({ children, text }: { children?: ReactNode; text: string }) {
	return (
		<div className="rounded-[24px] bg-background">
			<div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[24px] bg-frame px-5 py-3.5">
				<p className="min-w-0 flex-1 basis-60 text-[14px] text-foreground/75">
					{text}
				</p>
				{children}
			</div>
		</div>
	);
}

/** The foot of a conversation: the field to write in, or why there is none. */
export function ConversationFoot({
	chat,
	onBlock,
	onDelete,
	onSend,
}: {
	chat: Conversation;
	onBlock: () => void;
	onDelete: () => void;
	onSend: (body: string) => void;
}) {
	const { blocked, id, person, request, send } = chat.shown;
	const { name } = person;
	if (blocked) {
		return (
			<Note text={`You blocked ${name}. Neither of you can message the other.`}>
				<button
					className={PANEL_ACTION}
					disabled={chat.working}
					onClick={chat.unblock}
					type="button"
				>
					Unblock
				</button>
			</Note>
		);
	}
	if (request) {
		return (
			<Note
				text={`${name} wants to message you. Accept to write back. They are not told if you delete or block.`}
			>
				<div className="flex flex-wrap gap-2">
					<button
						className={PANEL_ACTION}
						disabled={chat.working}
						onClick={onBlock}
						type="button"
					>
						Block
					</button>
					<button
						className={PANEL_ACTION}
						disabled={chat.working}
						onClick={onDelete}
						type="button"
					>
						Delete
					</button>
					<button
						className={PANEL_ACTION_SOLID}
						disabled={chat.working}
						onClick={chat.accept}
						type="button"
					>
						Accept
					</button>
				</div>
			</Note>
		);
	}
	if (send === "waiting") {
		return (
			<Note
				text={`Your request was sent. You can write again once ${name} accepts it.`}
			/>
		);
	}
	if (send === "unverified") {
		return (
			<Note text="Confirm your email address to send messages.">
				<Link className={PANEL_ACTION} href="/account">
					Open account
				</Link>
			</Note>
		);
	}
	if (send === "closed") {
		return <Note text={`You can't message ${name} right now.`} />;
	}
	return <ComposeBar conversationId={id} name={name} onSend={onSend} />;
}
