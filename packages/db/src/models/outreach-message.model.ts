import mongoose from "mongoose";

const { Schema } = mongoose;

// One outreach email that left through useSend: a first email, the one
// follow-up, or an approved reply. Recipient as a hash and a masked form
// only. Caps, ceilings and bounce rates are counted from these rows.
const outreachMessageSchema = new Schema(
	{
		targetId: { type: String, required: true },
		kind: {
			type: String,
			enum: ["first", "followup", "reply"],
			required: true,
		},
		segment: { type: String, required: true },
		templateId: { type: String, required: true },
		toHash: { type: String, required: true },
		toMasked: { type: String, required: true },
		domain: { type: String, required: true },
		subject: { type: String, required: true },
		status: {
			type: String,
			enum: [
				"sent",
				"delivered",
				"bounced",
				"complained",
				"failed",
				"suppressed",
			],
			required: true,
		},
		providerId: { type: String, default: null },
		// SES's id of the mail, which its Message-ID is made of. Not known until
		// SES reports on the mail.
		mailId: { type: String },
		sentAt: { type: Date, required: true },
		sentBy: { type: String, default: null },
	},
	{ timestamps: true }
);

outreachMessageSchema.index({ sentAt: -1 });
outreachMessageSchema.index({ providerId: 1 }, { sparse: true });
outreachMessageSchema.index({ mailId: 1 }, { sparse: true });
outreachMessageSchema.index({ subject: 1, sentAt: -1 });
outreachMessageSchema.index({ toHash: 1, sentAt: -1 });
outreachMessageSchema.index({ domain: 1, kind: 1, sentAt: -1 });

const OutreachMessage =
	mongoose.models.OutreachMessage ??
	mongoose.model("OutreachMessage", outreachMessageSchema);

export { OutreachMessage };
