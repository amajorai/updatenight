import mongoose from "mongoose";

const { Schema } = mongoose;

// One code per user and one user per code. Ids are the user ids of the auth
// tables, kept as text.
const referralCodeSchema = new Schema(
	{
		userId: { type: String, required: true },
		code: { type: String, required: true },
	},
	{ timestamps: { createdAt: true, updatedAt: false } }
);

referralCodeSchema.index({ userId: 1 }, { unique: true });
referralCodeSchema.index({ code: 1 }, { unique: true });

const referralSchema = new Schema(
	{
		referrerUserId: { type: String, required: true },
		referredUserId: { type: String, required: true },
		code: { type: String, required: true },
		source: { type: String, enum: ["invite", "share"], required: true },
		status: {
			type: String,
			enum: ["pending", "qualified", "rewarded", "rejected"],
			default: "pending",
			required: true,
		},
		// The first paid order of the referred user and when it was paid.
		orderId: { type: String },
		qualifiedAt: { type: Date },
		rewardedAt: { type: Date },
		rejectedReason: {
			type: String,
			enum: [
				"self_referral_email",
				"self_referral_device",
				"refunded",
				"yearly_cap",
				"admin",
			],
		},
		// Keyed hash of the address the account was created from. The address
		// itself is never stored.
		ipHash: { type: String },
	},
	{ timestamps: true }
);

// A user is referred once: the first attribution stays and a second insert
// fails.
referralSchema.index({ referredUserId: 1 }, { unique: true });
// One order qualifies one referral.
referralSchema.index(
	{ orderId: 1 },
	{ unique: true, partialFilterExpression: { orderId: { $type: "string" } } }
);
// The referrer's dashboard and the yearly cap.
referralSchema.index({ referrerUserId: 1, status: 1, qualifiedAt: 1 });
// Rewards that are due, and the admin list by status.
referralSchema.index({ status: 1, qualifiedAt: 1 });

const ReferralCode =
	mongoose.models.ReferralCode ??
	mongoose.model("ReferralCode", referralCodeSchema);
const Referral =
	mongoose.models.Referral ?? mongoose.model("Referral", referralSchema);

export { Referral, ReferralCode };
