"use client";

import type { ConversationDetail, SentMessage } from "@updatenight/types";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiDelete, apiGet, apiPost, apiPut } from "@/src/lib/api";
import { isNotFoundError } from "@/src/lib/api-error";
import { useLiveState } from "@/src/lib/live-state";
import {
	BOX_PATHS,
	conversationApiPath,
	isRefused,
	mergeMessages,
	messageError,
	sendProblem,
	stillUnsent,
	type UnsentMessage,
} from "@/src/lib/messages";
import {
	deletedMessages,
	dropConversation,
	messageDrafts,
	readConversation,
	refreshMessageSettings,
	unsentMessages,
} from "./message-state";
import { usePoll } from "./use-poll";
import { refreshUnread } from "./use-unread-messages";

const EVERY_MS = 8000;
const NONE: UnsentMessage[] = [];

/** Without what the viewer deleted here: a late answer can still hold it. */
function withoutDeleted(detail: ConversationDetail): ConversationDetail {
	return {
		...detail,
		messages: detail.messages.filter(({ id }) => !deletedMessages.get(id)),
	};
}

/** One conversation: its messages, kept up to date, and what can be done. */
export function useConversation(initial: ConversationDetail) {
	const { id } = initial;
	const path = conversationApiPath(id);
	const router = useRouter();
	const [shown, setShown] = useState(() => withoutDeleted(initial));
	const [gone, setGone] = useState(false);
	const [working, setWorking] = useState(false);
	const [loadingOlder, setLoadingOlder] = useState(false);
	const unsent = stillUnsent(
		useLiveState(unsentMessages, id) ?? NONE,
		shown.messages
	);
	// The last message a check has answered. A message sent from here does not
	// count: the other person may have written one just before it.
	const checkedTo = useRef(initial.messages.at(-1)?.sentAt);
	const readTo = useRef<string | null>(null);
	const lastSend = useRef<Promise<void>>(Promise.resolve());

	const refresh = useCallback(async () => {
		const after = checkedTo.current;
		try {
			const next = await apiGet<ConversationDetail>(
				after ? `${path}?after=${encodeURIComponent(after)}` : path
			);
			checkedTo.current = next.messages.at(-1)?.sentAt ?? after;
			setShown((now) =>
				withoutDeleted({
					...next,
					hasOlder: after ? now.hasOlder : next.hasOlder,
					messages: mergeMessages(now.messages, next.messages),
				})
			);
		} catch (error) {
			if (!isNotFoundError(error)) {
				throw error;
			}
			// The other account was removed, or messages were switched off.
			setGone(true);
			dropConversation(id);
		}
	}, [id, path]);

	const newestId = shown.messages.filter((message) => !message.mine).at(-1)?.id;
	const markRead = useCallback(async () => {
		if (!newestId || readTo.current === newestId) {
			return;
		}
		readTo.current = newestId;
		try {
			await apiPost(`${path}/read`, { messageId: newestId });
			readConversation(id);
			await refreshUnread();
		} catch {
			// The next check tries again.
			readTo.current = null;
		}
	}, [id, newestId, path]);

	useEffect(() => {
		markRead();
	}, [markRead]);

	usePoll(async () => {
		await refresh();
		await markRead();
	}, EVERY_MS);

	function keepUnsent(change: (items: UnsentMessage[]) => UnsentMessage[]) {
		unsentMessages.sync(id, change(unsentMessages.get(id) ?? NONE));
	}

	async function post({ body, clientId }: UnsentMessage) {
		try {
			const { message } = await apiPost<SentMessage>(`${path}/messages`, {
				body,
				clientId,
			});
			setShown((now) => ({
				...now,
				messages: mergeMessages(now.messages, [message]),
			}));
			keepUnsent((items) => items.filter((item) => item.clientId !== clientId));
		} catch (error) {
			const problem = sendProblem(error);
			keepUnsent((items) =>
				items.map((item) =>
					item.clientId === clientId ? { ...item, problem } : item
				)
			);
			if (isRefused(error)) {
				// What the viewer may do changed: show it at the foot.
				refresh().catch(() => undefined);
			}
		}
	}

	/** Sends one message after the other, so they arrive in this order. */
	function queue(item: UnsentMessage) {
		lastSend.current = lastSend.current.then(() => post(item));
	}

	function send(body: string) {
		const item = { body, clientId: crypto.randomUUID(), problem: null };
		keepUnsent((items) => [...items, item]);
		queue(item);
	}

	function sendAgain(item: UnsentMessage) {
		const again = { ...item, problem: null };
		keepUnsent((items) =>
			items.map((other) => (other.clientId === item.clientId ? again : other))
		);
		queue(again);
	}

	function discard(item: UnsentMessage) {
		keepUnsent((items) =>
			items.filter((other) => other.clientId !== item.clientId)
		);
	}

	async function loadOlder(beforeShown: () => void) {
		const first = shown.messages[0];
		if (!first) {
			return;
		}
		setLoadingOlder(true);
		try {
			const older = await apiGet<ConversationDetail>(
				`${path}?before=${encodeURIComponent(first.id)}`
			);
			beforeShown();
			setShown((now) =>
				withoutDeleted({
					...now,
					hasOlder: older.hasOlder,
					messages: mergeMessages(now.messages, older.messages),
				})
			);
		} catch (error) {
			toast.error(
				messageError(error, "Could not load earlier messages. Try again.")
			);
		} finally {
			setLoadingOlder(false);
		}
	}

	/** Runs one change; says so and answers false when it did not work. */
	async function change(
		action: () => Promise<unknown>,
		otherwise: string
	): Promise<boolean> {
		setWorking(true);
		try {
			await action();
			return true;
		} catch (error) {
			toast.error(messageError(error, otherwise));
			return false;
		} finally {
			setWorking(false);
		}
	}

	/** Shows a change at once, then what the server says. */
	function changed(next: Partial<ConversationDetail>) {
		setShown((now) => ({ ...now, ...next }));
		refresh().catch(() => undefined);
		refreshUnread().catch(() => undefined);
	}

	async function accept() {
		const done = await change(
			() => apiPost(`${path}/accept`),
			"Could not accept the request. Try again."
		);
		if (done) {
			dropConversation(id);
			changed({ request: false, send: "yes" });
		}
	}

	async function block() {
		const done = await change(
			() => apiPut(`${path}/block`),
			"Could not block. Try again."
		);
		if (done) {
			dropConversation(id);
			changed({ blocked: true, send: "closed" });
			refreshMessageSettings();
		}
	}

	async function unblock() {
		const done = await change(
			() => apiDelete(`${path}/block`),
			"Could not unblock. Try again."
		);
		if (done) {
			changed({ blocked: false });
			refreshMessageSettings();
		}
	}

	async function removeConversation() {
		const done = await change(
			() => apiDelete(path),
			"Could not delete the conversation. Try again."
		);
		if (done) {
			dropConversation(id);
			messageDrafts.sync(id, "");
			unsentMessages.sync(id, NONE);
			refreshUnread().catch(() => undefined);
			toast.success("Conversation deleted");
			router.replace(BOX_PATHS[shown.request ? "requests" : "messages"]);
		}
	}

	async function removeMessage(messageId: string) {
		const done = await change(
			() => apiDelete(`${path}/messages/${encodeURIComponent(messageId)}`),
			"Could not delete the message. Try again."
		);
		if (done) {
			deletedMessages.set(messageId, "deleted");
			setShown(withoutDeleted);
		}
	}

	return {
		accept,
		block,
		discard,
		gone,
		loadingOlder,
		loadOlder,
		removeConversation,
		removeMessage,
		send,
		sendAgain,
		shown,
		unblock,
		unsent,
		working,
	};
}

export type Conversation = ReturnType<typeof useConversation>;
