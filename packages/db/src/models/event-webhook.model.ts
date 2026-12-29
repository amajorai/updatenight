import { EVENT_WEBHOOK_EVENTS } from "@updatenight/types/event-webhooks";
import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One address of a member that gets a signed POST for each new item of the
 * events they chose. Not to be mixed up with `Subscription`, which is a paid
 * plan.
 */
const eventWebhookSchema = new Schema(
	{
		userId: { type: String, required: true },
		// 0 to 4. With the unique index below it keeps a member at five
		// webhooks, also when two requests create one at the same moment.
		slot: { type: Number, required: true, min: 0 },
		url: { type: String, required: true },
		events: [{ type: String, enum: EVENT_WEBHOOK_EVENTS }],
		// Sealed with EVENT_WEBHOOKS_SECRET_KEY, never the plain secret.
		secret: { type: String, required: true },
		active: { type: Boolean, default: true },
		// Deliveries in a row that used up every try.
		failureCount: { type: Number, default: 0 },
	},
	{ timestamps: true, versionKey: false }
);

eventWebhookSchema.index({ userId: 1, slot: 1 }, { unique: true });

const EventWebhook =
	mongoose.models.EventWebhook ??
	mongoose.model("EventWebhook", eventWebhookSchema);

export type EventWebhookRecord = mongoose.InferSchemaType<
	typeof eventWebhookSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { EventWebhook };
