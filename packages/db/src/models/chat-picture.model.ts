import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * A picture a member added to an AI chat. It is private: every read carries
 * the member's id, and `key` (its name in the private storage) never leaves
 * the server. `sentAt` is null until a message carries it; one that was never
 * sent is removed after a day.
 */
const chatPictureSchema = new Schema(
	{
		userId: { type: String, required: true },
		/** The chat it was added to; it can be sent in no other. */
		chatId: { type: String, required: true, maxlength: 64 },
		key: { type: String, required: true },
		type: { type: String, required: true },
		width: { type: Number, required: true },
		height: { type: Number, required: true },
		bytes: { type: Number, required: true },
		sentAt: { type: Date, default: null },
		createdAt: { type: Date, required: true },
	},
	{ collection: "chat_pictures", versionKey: false }
);

chatPictureSchema.index({ userId: 1, chatId: 1 });
chatPictureSchema.index({ userId: 1, createdAt: 1 });

const ChatPicture =
	mongoose.models.ChatPicture ??
	mongoose.model("ChatPicture", chatPictureSchema);

export { ChatPicture };
