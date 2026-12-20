"use client";

import { Spinner } from "@updatenight/ui/components/spinner";
import { generateId, type UIMessage } from "ai";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchConversation } from "./agent-api";
import { pill } from "./approve-card";

/** The chat this browser has open, so a refresh or a new tab reopens it. */
const CHAT_ID_STORAGE_KEY = "updatenight:agent-chat-id";

function storedChatId(): string | null {
	try {
		return window.localStorage.getItem(CHAT_ID_STORAGE_KEY);
	} catch {
		return null;
	}
}

export function storeChatId(id: string | null) {
	try {
		if (id) {
			window.localStorage.setItem(CHAT_ID_STORAGE_KEY, id);
		} else {
			window.localStorage.removeItem(CHAT_ID_STORAGE_KEY);
		}
	} catch {
		// Storage is off: the chat is still saved and listed in History.
	}
}

interface OpenChat {
	id: string;
	/** The saved messages it opened with. */
	messages: UIMessage[];
}

/**
 * The chat the popup shows. The server keeps every chat of the member; this
 * browser remembers which one is open and loads it from the server, so a
 * refresh, Back/Forward or a new tab shows the same conversation.
 */
export function useOpenChat() {
	const [chat, setChat] = useState<OpenChat>(() => ({
		id: generateId(),
		messages: [],
	}));
	const [loading, setLoading] = useState<"idle" | "loading" | "error">("idle");
	// The chat asked for last; an older load that ends later is dropped.
	const wanted = useRef<string | null>(null);

	const fresh = useCallback(() => {
		wanted.current = null;
		storeChatId(null);
		setLoading("idle");
		setChat({ id: generateId(), messages: [] });
	}, []);

	const open = useCallback(
		async (id: string) => {
			wanted.current = id;
			setLoading("loading");
			try {
				const saved = await fetchConversation(id);
				if (wanted.current !== id) {
					return;
				}
				if (!saved) {
					fresh();
					return;
				}
				storeChatId(id);
				setChat({ id, messages: saved.messages });
				setLoading("idle");
			} catch {
				if (wanted.current === id) {
					setLoading("error");
				}
			}
		},
		[fresh]
	);

	const retry = useCallback(() => {
		if (wanted.current) {
			open(wanted.current);
		}
	}, [open]);

	useEffect(() => {
		const id = storedChatId();
		if (id) {
			open(id);
		}
	}, [open]);

	return { chat, fresh, loading, open, retry, wanted };
}

/** A saved chat on its way, or one that could not be loaded. */
export function ChatLoading({
	failed,
	onNewChat,
	onRetry,
}: {
	failed: boolean;
	onNewChat: () => void;
	onRetry: () => void;
}) {
	if (!failed) {
		return (
			<div
				className="flex flex-1 items-center justify-center gap-2 text-[13px] text-muted-foreground"
				role="status"
			>
				<Spinner />
				Loading chat
			</div>
		);
	}
	const button = `${pill} h-9 bg-muted text-foreground hover:bg-muted/70`;
	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
			<p className="text-[14px] text-muted-foreground">
				Couldn't load this chat.
			</p>
			<div className="flex gap-2">
				<button className={button} onClick={onRetry} type="button">
					Try again
				</button>
				<button className={button} onClick={onNewChat} type="button">
					New chat
				</button>
			</div>
		</div>
	);
}
