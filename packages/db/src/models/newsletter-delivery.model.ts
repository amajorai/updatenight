import { DELIVERY_STATUSES } from "@updatenight/types/newsletter";
import mongoose from "mongoose";

const { Schema } = mongoose;

// One row per issue and reader: the email itself and what the reader did
// with it. Made before the email is handed over, so a run that stops can go
// on and nobody gets an issue twice.
const newsletterDeliverySchema = new Schema(
	{
		issueId: {
			type: Schema.Types.ObjectId,
			ref: "NewsletterIssue",
			required: true,
		},
		subscriberId: {
			type: Schema.Types.ObjectId,
			ref: "NewsletterSubscriber",
			required: true,
		},
		to: { type: String, required: true },
		status: { type: String, enum: DELIVERY_STATUSES, default: "queued" },
		// Set by the run that is about to send this row, so two runs never
		// hand the same email over.
		claimedAt: { type: Date },
		// The first try that got no answer: a run that died after the claim,
		// or a provider that did not answer. The provider keeps its key for
		// 24 hours, so 23 hours after this the row is left out, not tried.
		triedAt: { type: Date },
		provider: { type: String },
		providerId: { type: String },
		sentAt: { type: Date },
		deliveredAt: { type: Date },
		error: { type: String },
		firstOpenedAt: { type: Date },
		lastOpenedAt: { type: Date },
		opens: { type: Number, default: 0 },
		firstClickedAt: { type: Date },
		clicks: { type: Number, default: 0 },
		// The indexes of the issue links this reader clicked, each once.
		clickedLinks: { type: [Number], default: [] },
		unsubscribedAt: { type: Date },
		bouncedAt: { type: Date },
		complainedAt: { type: Date },
	},
	{ timestamps: true }
);

newsletterDeliverySchema.index(
	{ issueId: 1, subscriberId: 1 },
	{ unique: true }
);
// The rows a run still has to send, and the counts of an issue.
newsletterDeliverySchema.index({ issueId: 1, status: 1, _id: 1 });
// Provider webhooks find the row by the provider's id.
newsletterDeliverySchema.index({ providerId: 1 }, { sparse: true });
// What one reader got, newest first.
newsletterDeliverySchema.index({ subscriberId: 1, createdAt: -1 });

const NewsletterDelivery =
	mongoose.models.NewsletterDelivery ??
	mongoose.model("NewsletterDelivery", newsletterDeliverySchema);

export { NewsletterDelivery };
