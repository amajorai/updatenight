import { MESSAGE_MAX_LENGTH } from "@updatenight/types";
import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One direct message, plain text. Not end-to-end encrypted. The error texts
 * are fixed: mongoose would put the value, so the message, into them.
 */
const directMessageSchema = new Schema(
	{
		conversationId: { type: String, required: true },
		senderId: { type: String, required: true },
		body: {
			type: String,
			required: true,
			maxlength: [MESSAGE_MAX_LENGTH, "The message is too long"],
		},
		// Made by the sender's app: a retry with the same id stores nothing.
		clientId: { type: String, required: true },
		// Who deleted it for themselves. Gone for both means deleted.
		deletedFor: { type: [String], default: [] },
	},
	{
		collection: "direct_messages",
		timestamps: { createdAt: true, updatedAt: false },
	}
);

directMessageSchema.index({ senderId: 1, clientId: 1 }, { unique: true });
directMessageSchema.index({ conversationId: 1, createdAt: -1, _id: -1 });

const DirectMessage =
	mongoose.models.DirectMessage ??
	mongoose.model("DirectMessage", directMessageSchema);

/** A message as `lean()` returns it. */
export interface DirectMessageRecord {
	_id: mongoose.Types.ObjectId | string;
	body: string;
	clientId: string;
	conversationId: string;
	createdAt: Date;
	deletedFor: string[];
	senderId: string;
}

export { DirectMessage };
