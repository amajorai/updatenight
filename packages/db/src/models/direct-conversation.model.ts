import mongoose from "mongoose";

const { Schema } = mongoose;

export const CONVERSATION_STATES = ["request", "open"] as const;

/**
 * One conversation of two people. It holds no message text. Every read goes
 * through `members`, so a person only ever finds their own conversations.
 */
const directConversationSchema = new Schema(
	{
		// The two user ids in order, joined: one conversation per pair.
		pairKey: { type: String, required: true },
		members: { type: [String], required: true },
		startedBy: { type: String, required: true },
		// "request" until the person who was written to accepts or answers.
		state: { type: String, enum: CONVERSATION_STATES, required: true },
		// The client id of the one message a request may hold, and since when.
		requestClientId: { type: String },
		requestedAt: { type: Date, required: true },
		lastMessageId: { type: String, default: null },
		lastMessageAt: { type: Date, required: true },
		// The user ids that have something new here, and those whose lists do
		// not show it (deleted for them, blocked, or no message stored yet).
		unreadFor: { type: [String], default: [] },
		hiddenFor: { type: [String], default: [] },
		// Per user id: the last message they saw, and up to when they deleted
		// the conversation for themselves. Neither is ever shown to the other.
		readAt: { type: Map, of: Date, default: {} },
		clearedAt: { type: Map, of: Date, default: {} },
	},
	{ collection: "direct_conversations", timestamps: true }
);

directConversationSchema.index({ pairKey: 1 }, { unique: true });
// The lists of a person, newest first.
directConversationSchema.index({ members: 1, lastMessageAt: -1 });
// The count of the menu, asked often.
directConversationSchema.index({ unreadFor: 1 });

const DirectConversation =
	mongoose.models.DirectConversation ??
	mongoose.model("DirectConversation", directConversationSchema);

/** A conversation as `lean()` returns it. */
export interface DirectConversationRecord {
	_id: mongoose.Types.ObjectId | string;
	clearedAt?: Record<string, Date>;
	createdAt: Date;
	hiddenFor: string[];
	lastMessageAt: Date;
	lastMessageId?: string | null;
	members: string[];
	pairKey: string;
	readAt?: Record<string, Date>;
	requestClientId?: string;
	requestedAt: Date;
	startedBy: string;
	state: (typeof CONVERSATION_STATES)[number];
	unreadFor: string[];
}

export { DirectConversation };
