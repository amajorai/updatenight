import {
	OUTBOUND_EMAIL_KINDS,
	OUTBOUND_EMAIL_STATUSES,
} from "@updatenight/types/deals";
import mongoose from "mongoose";

const { Schema } = mongoose;

// One row per deal invite or reminder: who, which campaign, which template
// version, its state, and the provider's message id once sent.
const outboundEmailSchema = new Schema(
	{
		merchantContactId: {
			type: Schema.Types.ObjectId,
			ref: "MerchantContact",
			required: true,
		},
		campaignId: {
			type: Schema.Types.ObjectId,
			ref: "Campaign",
			required: true,
		},
		kind: { type: String, enum: OUTBOUND_EMAIL_KINDS, required: true },
		templateVersion: { type: String, required: true },
		to: { type: String, required: true },
		subject: { type: String, required: true },
		status: {
			type: String,
			enum: OUTBOUND_EMAIL_STATUSES,
			default: "queued",
		},
		provider: { type: String },
		providerId: { type: String },
		sentAt: { type: Date },
		error: { type: String },
	},
	{ timestamps: true }
);

// Has this contact had this campaign's invite or reminder yet.
outboundEmailSchema.index({ campaignId: 1, merchantContactId: 1, kind: 1 });
// The daily cap counts what went out today.
outboundEmailSchema.index({ sentAt: -1 });
// Bounce and complaint webhooks find the row by the provider's id.
outboundEmailSchema.index({ providerId: 1 }, { sparse: true });

const OutboundEmail =
	mongoose.models.OutboundEmail ??
	mongoose.model("OutboundEmail", outboundEmailSchema);

export { OutboundEmail };
