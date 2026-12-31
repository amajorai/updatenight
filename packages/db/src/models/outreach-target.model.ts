import mongoose from "mongoose";

const { Schema } = mongoose;

// One outreach recipient (row OR, GTM TARGETING section 10). The full
// address is personal data: it is kept here once, only for sending, and
// everywhere else (messages, suppression, logs) only its hash or a masked
// form. Rejected rows keep the reason so GTM sees why in the admin view.
const outreachTargetSchema = new Schema(
	{
		segment: {
			type: String,
			enum: ["P1", "P2", "S", "L", "F", "J"],
			required: true,
		},
		project: { type: String, required: true },
		company: { type: String, default: null },
		greeting: { type: String, required: true },
		email: { type: String, required: true },
		emailHash: { type: String, required: true },
		emailMasked: { type: String, required: true },
		domain: { type: String, required: true },
		emailSourceUrl: { type: String, required: true },
		emailSourceText: { type: String, required: true },
		emailReadAt: { type: Date, required: true },
		contactPurpose: {
			type: String,
			enum: ["contact", "press", "partnerships"],
			required: true,
		},
		country: { type: String, default: null },
		timezone: { type: String, default: null },
		region: {
			type: String,
			enum: ["americas", "asia", "europe"],
			required: true,
		},
		foundVia: { type: String, required: true },
		category: { type: String, default: null },
		categoryUrl: { type: String, default: null },
		listingUrl: { type: String, default: null },
		entryId: { type: String, default: null },
		views30d: { type: Number, default: null },
		// S, L, F and J fields (advisory, launch, perks, job), by name.
		extra: { type: Schema.Types.Mixed, default: {} },
		origin: { type: String, enum: ["finder", "import"], required: true },
		status: {
			type: String,
			enum: ["queued", "rejected", "contacted", "done", "stopped"],
			required: true,
		},
		rejectReason: { type: String, default: null },
		firstSentAt: { type: Date, default: null },
		firstProviderId: { type: String, default: null },
		followUpSentAt: { type: Date, default: null },
		// When useSend was first asked for a send it has not answered yet.
		askedAt: { type: Date, default: null },
		// The days on which a check of a queued target gave no answer.
		checkFailedAt: { type: Date, default: null },
		checkFailedDays: { type: Number, default: 0 },
	},
	{ timestamps: true }
);

// One target per address: an address is never queued twice.
outreachTargetSchema.index({ emailHash: 1 }, { unique: true });
// The sender's queue and the follow-up pass.
outreachTargetSchema.index({ status: 1, createdAt: 1 });
outreachTargetSchema.index({ status: 1, firstSentAt: 1 });
outreachTargetSchema.index({ domain: 1 });

const OutreachTarget =
	mongoose.models.OutreachTarget ??
	mongoose.model("OutreachTarget", outreachTargetSchema);

export { OutreachTarget };
