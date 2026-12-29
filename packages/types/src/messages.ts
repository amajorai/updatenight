/**
 * Direct messages: two people write to each other in one conversation. One
 * place for these shapes; the API, the database models and the web app read
 * them from here.
 */

/** Most characters of one message. */
export const MESSAGE_MAX_LENGTH = 2000;

/**
 * Who can start a conversation with somebody. A first message from a person
 * they do not follow waits as a request.
 */
export const MESSAGE_AUDIENCES = ["everyone", "following", "nobody"] as const;

export type MessageAudience = (typeof MESSAGE_AUDIENCES)[number];

/** The two lists of /messages: conversations, and requests to decide on. */
export const MESSAGE_BOXES = ["messages", "requests"] as const;

export type MessageBox = (typeof MESSAGE_BOXES)[number];

/**
 * Whether the viewer can write now.
 *
 * - yes: they can.
 * - waiting: their request was sent; nothing more until it is accepted.
 * - unverified: they have to confirm their email address first.
 * - closed: the other person cannot be written to. It never says why.
 */
export type MessageSendState = "closed" | "unverified" | "waiting" | "yes";

/** The other person of a conversation, as the viewer sees them. */
export interface MessagePerson {
	/** The handle of their public profile, or null when they have none. */
	handle: string | null;
	image: string | null;
	name: string;
}

export interface DirectMessageItem {
	body: string;
	/** The sender's own id of the message, only on the viewer's messages. */
	clientId?: string;
	id: string;
	mine: boolean;
	sentAt: string;
}

/** One row of a list of conversations. */
export interface ConversationSummary {
	id: string;
	/** The last message, or null when the viewer deleted it. */
	last: { mine: boolean; text: string } | null;
	lastAt: string;
	person: MessagePerson;
	/** How many messages the viewer has not read. */
	unread: number;
	/** The viewer's own request, not accepted yet. */
	waiting: boolean;
}

export interface ConversationList {
	items: ConversationSummary[];
	/** Pass it as `before` for the next page; null on the last one. */
	nextBefore: string | null;
}

export interface ConversationDetail {
	/** The viewer blocked the other person. */
	blocked: boolean;
	/** There are older messages than the ones in the answer. */
	hasOlder: boolean;
	id: string;
	/** Oldest first. */
	messages: DirectMessageItem[];
	person: MessagePerson;
	/** A request the viewer still has to decide on. */
	request: boolean;
	send: MessageSendState;
}

/** Conversations with something new, per box. */
export interface UnreadMessages {
	messages: number;
	requests: number;
}

/** What the Message button of a profile needs to know. */
export interface MessageContact {
	conversationId: string | null;
	send: MessageSendState;
}

export interface SentMessage {
	conversationId: string;
	message: DirectMessageItem;
}

export interface BlockedPerson extends MessagePerson {
	id: string;
	since: string;
}

export interface MessageSettings {
	allow: MessageAudience;
	blocked: BlockedPerson[];
}
