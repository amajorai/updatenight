import mongoose from "mongoose";

const { Schema } = mongoose;

// A merchant's public business address for deal invites. Only addresses
// found on the merchant's own site or public profile; never personal ones.
const merchantContactSchema = new Schema(
	{
		merchantUrl: { type: String, required: true },
		merchantName: { type: String },
		email: { type: String, required: true },
		// The page URL the address was found on.
		emailSource: { type: String, required: true },
		// An unsubscribe is honoured at once and kept forever.
		optedOut: { type: Boolean, default: false },
		optedOutAt: { type: Date },
		lastInvitedAt: { type: Date },
		invitedCampaignIds: {
			type: [{ type: Schema.Types.ObjectId, ref: "Campaign" }],
			default: [],
		},
		bounced: { type: Boolean, default: false },
		bouncedAt: { type: Date },
		complained: { type: Boolean },
	},
	{ timestamps: true }
);

merchantContactSchema.index({ merchantUrl: 1 }, { unique: true });
// The sender picks contacts that may be mailed, longest since an invite first.
merchantContactSchema.index({ optedOut: 1, bounced: 1, lastInvitedAt: 1 });

const MerchantContact =
	mongoose.models.MerchantContact ??
	mongoose.model("MerchantContact", merchantContactSchema);

export { MerchantContact };
