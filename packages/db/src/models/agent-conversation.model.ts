import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One AI chat conversation of a member, kept on the server so it is the
 * same after a reload, in a new tab and on another device. `chatId` is the
 * chat's own id (the page makes it); it is unique per member, never across
 * members, and every read and write carries the member's id. `messages` are
 * the UI messages as the chat route last saved them (the member's turns as
 * the route checked them, the assistant's as the server produced them).
 */
const agentConversationSchema = new Schema(
	{
		userId: { type: String, required: true },
		chatId: { type: String, required: true, maxlength: 64 },
		title: { type: String, required: true, maxlength: 120 },
		/** True once the member renamed it: the title no longer follows the chat. */
		renamed: { type: Boolean, default: false },
		messages: { type: [Schema.Types.Mixed], default: [] },
		messageCount: { type: Number, default: 0 },
	},
	{ timestamps: true, versionKey: false, minimize: false }
);

agentConversationSchema.index({ userId: 1, chatId: 1 }, { unique: true });
agentConversationSchema.index({ userId: 1, updatedAt: -1, _id: -1 });

const AgentConversation =
	mongoose.models.AgentConversation ??
	mongoose.model("AgentConversation", agentConversationSchema);

export { AgentConversation };
