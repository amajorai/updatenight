import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One browser that gets a member's alerts through Web Push. The endpoint is
 * the push service address the browser gave; a browser that signs in as
 * another member and turns alerts on moves its row to that member. Deleted
 * when the member turns alerts off there, signs out there, or the push
 * service says the subscription is gone.
 */
const pushSubscriptionSchema = new Schema(
	{
		userId: { type: String, required: true },
		endpoint: { type: String, required: true },
		p256dh: { type: String, required: true },
		auth: { type: String, required: true },
	},
	{ timestamps: true }
);

pushSubscriptionSchema.index({ endpoint: 1 }, { unique: true });
pushSubscriptionSchema.index({ userId: 1 });

const PushSubscription =
	mongoose.models.PushSubscription ??
	mongoose.model("PushSubscription", pushSubscriptionSchema);

export type PushSubscriptionRecord = mongoose.InferSchemaType<
	typeof pushSubscriptionSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { PushSubscription };
