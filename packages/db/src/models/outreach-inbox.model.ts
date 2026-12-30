import mongoose from "mongoose";

const { Schema } = mongoose;

// One inbound email to the outreach reply address (SES receiving on
// hello.updatenight.com). Only what GTM needs to read and answer it: the
// sender as a hash and a masked form, the subject, the new text of the
// reply (quoted thread cut), threading ids and the category.
const outreachReplySchema = new Schema(
	{
		// SES's message id of the received mail: one row per mail.
		inboundId: { type: String, required: true },
		receivedAt: { type: Date, required: true },
		fromHash: { type: String, required: true },
		fromMasked: { type: String, required: true },
		targetId: { type: String, default: null },
		// No single project fits the reply, so a person has to look at it. The
		// follow-ups of these targets wait until it is handled.
		needsPerson: { type: Boolean, default: false },
		heldTargetIds: { type: [String], default: [] },
		subject: { type: String, default: "" },
		text: { type: String, default: "" },
		messageIdHeader: { type: String, default: null },
		references: { type: String, default: null },
		category: { type: String, required: true },
		// What happened at once: "suppressed", "follow-up cancelled" ...
		actions: { type: [String], default: [] },
		handled: { type: Boolean, default: false },
		handledBy: { type: String, default: null },
		answeredWith: { type: String, default: null },
		answeredAt: { type: Date, default: null },
	},
	{ timestamps: true }
);

outreachReplySchema.index({ inboundId: 1 }, { unique: true });
outreachReplySchema.index({ receivedAt: -1 });
outreachReplySchema.index({ category: 1, receivedAt: -1 });
outreachReplySchema.index({ handled: 1, heldTargetIds: 1 });

const OutreachReply =
	mongoose.models.OutreachReply ??
	mongoose.model("OutreachReply", outreachReplySchema);

// The global outreach suppression list. "address" rows key on the address
// hash, "domain" rows on the registrable domain. Never removed by code.
const outreachSuppressionSchema = new Schema(
	{
		kind: { type: String, enum: ["address", "domain"], required: true },
		key: { type: String, required: true },
		masked: { type: String, required: true },
		reason: { type: String, required: true },
		by: { type: String, default: null },
		at: { type: Date, required: true },
	},
	{ timestamps: true }
);

outreachSuppressionSchema.index({ kind: 1, key: 1 }, { unique: true });
outreachSuppressionSchema.index({ at: -1 });

const OutreachSuppression =
	mongoose.models.OutreachSuppression ??
	mongoose.model("OutreachSuppression", outreachSuppressionSchema);

// A per-user token for the outreach inbox API, revocable. Only its
// SHA-256 is stored; the token is shown once when made.
const outreachApiTokenSchema = new Schema(
	{
		userId: { type: String, required: true },
		label: { type: String, required: true },
		tokenHash: { type: String, required: true },
		prefix: { type: String, required: true },
		lastUsedAt: { type: Date, default: null },
		revokedAt: { type: Date, default: null },
		revokedBy: { type: String, default: null },
	},
	{ timestamps: true }
);

outreachApiTokenSchema.index({ tokenHash: 1 }, { unique: true });
outreachApiTokenSchema.index({ userId: 1 });

const OutreachApiToken =
	mongoose.models.OutreachApiToken ??
	mongoose.model("OutreachApiToken", outreachApiTokenSchema);

export { OutreachApiToken, OutreachReply, OutreachSuppression };
