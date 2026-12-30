import {
	type ConversationList,
	type ConversationSummary,
	type DirectMessageItem,
	MESSAGE_BOXES,
	type MessageSettings,
} from "@updatenight/types";
import { apiGet } from "@/src/lib/api";
import { createLiveState } from "@/src/lib/live-state";
import type { UnsentMessage } from "@/src/lib/messages";

/**
 * The lists of conversations as last loaded in this tab, by box, so Back
 * shows them as they are now and with the older pages still open.
 */
export const conversationLists = createLiveState<ConversationList>();

/** Messages the viewer deleted for themselves here, by message id. */
export const deletedMessages = createLiveState<"deleted">();

/**
 * What the viewer was writing, by conversation. It stays in the memory of
 * this tab only: a message that was not sent is stored nowhere.
 */
export const messageDrafts = createLiveState<string>();

/**
 * Messages on their way or not sent, by conversation, so one that failed is
 * still there to try again after a look at another page.
 */
export const unsentMessages = createLiveState<UnsentMessage[]>();

/**
 * Messages that were sent from here, by conversation, until the list the
 * server gives holds them: they stay in sight when the page opens again.
 */
export const sentMessages = createLiveState<DirectMessageItem[]>();

/** Who may write to the viewer, and who they blocked, under "me". */
export const messageSettings = createLiveState<MessageSettings>();

export const SETTINGS_PATH = "/api/messages/settings";

/**
 * Reads the settings again after a block or an unblock in a conversation, so
 * the account page lists the blocked people as they are now, on Back too.
 */
export async function refreshMessageSettings() {
	messageSettings.reset();
	try {
		messageSettings.sync("me", await apiGet<MessageSettings>(SETTINGS_PATH));
	} catch {
		// The account page then shows what the server gives it.
	}
}

/**
 * Takes an unblocked person out of the settings. `shown` is what the page
 * shows: this tab keeps none of its own before the first change here.
 */
export function dropBlocked(shown: MessageSettings, blockId: string) {
	const now = messageSettings.get("me") ?? shown;
	messageSettings.set("me", {
		...now,
		blocked: now.blocked.filter(({ id }) => id !== blockId),
	});
}

function changeRows(
	id: string,
	change: (item: ConversationSummary) => ConversationSummary[]
) {
	for (const box of MESSAGE_BOXES) {
		const list = conversationLists.get(box);
		if (list?.items.some((item) => item.id === id)) {
			conversationLists.sync(box, {
				...list,
				items: list.items.flatMap((item) =>
					item.id === id ? change(item) : [item]
				),
			});
		}
	}
}

/** Takes a conversation out of the lists: deleted, blocked or accepted. */
export function dropConversation(id: string) {
	changeRows(id, () => []);
}

/** The viewer has read a conversation. */
export function readConversation(id: string) {
	changeRows(id, (item) => [{ ...item, unread: 0 }]);
}
