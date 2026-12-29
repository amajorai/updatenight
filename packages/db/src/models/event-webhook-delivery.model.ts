import { EVENT_WEBHOOK_DELIVERY_STATUSES } from "@updatenight/types/event-webhooks";
import mongoose from "mongoose";

const { Schema } = mongoose;

/** Deliveries are kept for 30 days. */
export const EVENT_WEBHOOK_DELIVERY_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * One event for one webhook: waiting, delivered or given up. What the other
 * side answers is not stored, only its HTTP status.
 */
const eventWebhookDeliverySchema = new Schema(
	{
		subscriptionId: { type: Schema.Types.ObjectId, required: true },
		event: { type: String, required: true },
		eventId: { type: String, required: true },
		// The exact JSON text that is signed and sent, the same on every try.
		body: { type: String, required: true },
		status: {
			type: String,
			enum: EVENT_WEBHOOK_DELIVERY_STATUSES,
			default: "pending",
		},
		attempts: { type: Number, default: 0 },
		responseCode: { type: Number, default: null },
		// While a try runs this is the end of its lease, so a server that
		// stops halfway leaves the delivery for the next run.
		nextTryAt: { type: Date, default: null },
	},
	{ timestamps: true, versionKey: false }
);

// An event is never created twice for one webhook.
eventWebhookDeliverySchema.index(
	{ subscriptionId: 1, eventId: 1 },
	{ unique: true }
);
eventWebhookDeliverySchema.index({ status: 1, nextTryAt: 1 });
eventWebhookDeliverySchema.index({ subscriptionId: 1, createdAt: -1 });
eventWebhookDeliverySchema.index(
	{ createdAt: 1 },
	{ expireAfterSeconds: EVENT_WEBHOOK_DELIVERY_TTL_SECONDS }
);

const EventWebhookDelivery =
	mongoose.models.EventWebhookDelivery ??
	mongoose.model("EventWebhookDelivery", eventWebhookDeliverySchema);

export type EventWebhookDeliveryRecord = mongoose.InferSchemaType<
	typeof eventWebhookDeliverySchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { EventWebhookDelivery };
