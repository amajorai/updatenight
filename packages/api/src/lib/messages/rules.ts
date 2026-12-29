import type { DirectConversationRecord } from "@updatenight/db";

/** Why a write about messages was not done. The route turns it into a status. */
export type MessageRefusal =
	| "closed"
	| "limit"
	| "not-found"
	| "unverified"
	| "waiting";

const LINE_BREAKS = /\r\n?/g;
// Control characters other than a line break and a tab.
const CONTROL_CHARACTERS = /(?![\n\t])\p{Cc}/gu;
// Marks that turn the direction of the text around: they can make an address
// read like another one.
const DIRECTION_MARKS = /[\u202a-\u202e\u2066-\u2069]/g;
const WHITE_SPACE = /\s+/g;
/** Characters of the last message shown in a list. */
const LIST_TEXT_CHARS = 140;

/** The text as it is stored: plain, trimmed, without invisible controls. */
export function cleanMessage(value: string): string {
	return value
		.replace(LINE_BREAKS, "\n")
		.replace(CONTROL_CHARACTERS, "")
		.replace(DIRECTION_MARKS, "")
		.trim();
}

/** One line of a message for the list of conversations. */
export function listText(body: string): string {
	return body.replace(WHITE_SPACE, " ").slice(0, LIST_TEXT_CHARS);
}

/** The key of a pair of people, the same whoever starts. */
export function pairOf(a: string, b: string) {
	const members = [a, b].sort();
	return { members, pairKey: members.join(":") };
}

/** The other person of a conversation. */
export function otherMember(
	conversation: Pick<DirectConversationRecord, "members">,
	userId: string
): string {
	const [first = "", second = ""] = conversation.members;
	return first === userId ? second : first;
}

/** A request the viewer sent and the other person did not accept yet. */
export function isOwnRequest(
	conversation: Pick<DirectConversationRecord, "startedBy" | "state">,
	userId: string
): boolean {
	return conversation.state === "request" && conversation.startedBy === userId;
}

/** The messages of a conversation that a person can still see. */
export function visibleTo(
	conversation: Pick<DirectConversationRecord, "_id" | "clearedAt">,
	userId: string
): Record<string, unknown> {
	const cleared = conversation.clearedAt?.[userId];
	return {
		conversationId: String(conversation._id),
		deletedFor: { $ne: userId },
		...(cleared ? { createdAt: { $gt: cleared } } : {}),
	};
}
