import { MESSAGE_AUDIENCES } from "@updatenight/types";
import mongoose from "mongoose";

const { Schema } = mongoose;

/** Who may start a conversation with a person. No record means everyone. */
const messageSettingsSchema = new Schema(
	{
		userId: { type: String, required: true },
		allow: { type: String, enum: MESSAGE_AUDIENCES, default: "everyone" },
	},
	{ collection: "message_settings", timestamps: true }
);

messageSettingsSchema.index({ userId: 1 }, { unique: true });

const MessageSettings =
	mongoose.models.MessageSettings ??
	mongoose.model("MessageSettings", messageSettingsSchema);

export { MessageSettings };
