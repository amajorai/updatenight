import mongoose from "mongoose";

const { Schema } = mongoose;

const subscriptionSchema = new Schema(
	{
		userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
		tier: {
			type: String,
			enum: ["free", "pro", "studio", "team", "lifetime"],
			required: true,
		},
		status: {
			type: String,
			enum: ["active", "canceled", "expired", "past_due"],
			required: true,
		},
		polarId: { type: String },
		currentPeriodEnd: { type: Date },
		expiresAt: { type: Date },
		// One-time orders of this account that were refunded in full. A payment
		// event of one of them that arrives late or again gives no plan.
		refundedOrderIds: { type: [String], default: undefined },
	},
	{ timestamps: true }
);

subscriptionSchema.index({ userId: 1 }, { unique: true });

const Subscription =
	mongoose.models.Subscription ??
	mongoose.model("Subscription", subscriptionSchema);

export { Subscription };
