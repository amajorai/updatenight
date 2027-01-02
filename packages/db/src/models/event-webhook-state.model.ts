import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * Where a job that looks for newly published items has come to: one row per
 * job (the event webhooks, the IndexNow sweep).
 */
const eventWebhookStateSchema = new Schema(
	{
		key: { type: String, required: true, unique: true },
		// Everything published before this moment has been handed out.
		cursor: { type: Date, required: true },
		// Drafts seen so far. A story has no publish time, and a tool published
		// by an admin may not have one either, so these are looked up again
		// until they are published or gone.
		waitingNews: [{ type: String }],
		waitingEntries: [{ type: String }],
	},
	{ timestamps: true, versionKey: false }
);

const EventWebhookState =
	mongoose.models.EventWebhookState ??
	mongoose.model("EventWebhookState", eventWebhookStateSchema);

export type EventWebhookStateRecord = mongoose.InferSchemaType<
	typeof eventWebhookStateSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { EventWebhookState };
