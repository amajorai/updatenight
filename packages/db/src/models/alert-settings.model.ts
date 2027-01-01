import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One member's alert channels (packages/api/src/lib/alerts). The Telegram
 * fields are set when the member opens the bot with a start code made in the
 * settings, and cleared on unlink, on /stop in the chat, or when Telegram
 * says the bot was blocked. Only the SHA-256 hash of a start code is kept.
 * A types list that is unset means every kind is on. Email keeps the kinds
 * that are turned off instead, so one atomic update can add a kind from a
 * link in a mail; unset means none is off. The topicSummary fields keep the
 * daily summary of followed topics to one a day: the day that was taken, and
 * how often and when to try again after a failure.
 */
const alertSettingsSchema = new Schema(
	{
		userId: { type: String, required: true },
		telegramChatId: { type: String },
		telegramName: { type: String },
		telegramLinkedAt: { type: Date },
		telegramTypes: { type: [String], default: undefined },
		linkCodeHash: { type: String },
		linkCodeExpiresAt: { type: Date },
		pushTypes: { type: [String], default: undefined },
		emailOff: { type: [String], default: undefined },
		phoneTypes: { type: [String], default: undefined },
		topicSummaryDay: { type: String },
		topicSummaryTries: { type: Number },
		topicSummaryAgain: { type: Date },
	},
	{ timestamps: true }
);

alertSettingsSchema.index({ userId: 1 }, { unique: true });
// One account per Telegram chat: linking a chat again moves it.
alertSettingsSchema.index(
	{ telegramChatId: 1 },
	{
		unique: true,
		partialFilterExpression: { telegramChatId: { $type: "string" } },
	}
);
alertSettingsSchema.index(
	{ linkCodeHash: 1 },
	{ partialFilterExpression: { linkCodeHash: { $type: "string" } } }
);

const AlertSettings =
	mongoose.models.AlertSettings ??
	mongoose.model("AlertSettings", alertSettingsSchema);

export type AlertSettingsRecord = mongoose.InferSchemaType<
	typeof alertSettingsSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { AlertSettings };
