import {
	SUBSCRIBER_SOURCES,
	SUBSCRIBER_STATUSES,
} from "@updatenight/types/newsletter";
import mongoose from "mongoose";

const { Schema } = mongoose;

// One row per address that asked for the newsletter. The address is stored
// lower-case and is the identity: an account is only linked to it (userId),
// so a reader without an account and a member are handled alike.
const newsletterSubscriberSchema = new Schema(
	{
		email: { type: String, required: true, lowercase: true, trim: true },
		status: {
			type: String,
			enum: SUBSCRIBER_STATUSES,
			default: "pending",
		},
		// The cadences the reader asked for. The daily digest is only sent
		// while the linked account has a paid plan, whatever this says.
		weekly: { type: Boolean, default: true },
		daily: { type: Boolean, default: false },
		// The For You edition: only sent to a reader linked to an account who
		// turned it on themselves.
		forYou: { type: Boolean, default: false },
		// The account with this address, once one is known. Only set from a
		// signed-in request or from an account whose address is verified.
		userId: { type: Schema.Types.ObjectId, ref: "User" },
		source: { type: String, enum: SUBSCRIBER_SOURCES, required: true },
		// Which form or page of the source, "home-rail" and so on.
		sourceDetail: { type: String },
		// When the reader confirmed the address (or the old list said so).
		confirmedAt: { type: Date },
		// When the last confirmation email went out, for the resend limit.
		confirmSentAt: { type: Date },
		// When each confirmation email of the last weeks went out. Anybody can
		// type an address into the form, so the number of these emails one
		// address gets is capped (confirmation-requests.ts).
		confirmSends: { type: [Date], default: [] },
		// The provider's ids of the last confirmation emails. Such an email
		// has no delivery row, so a bounce or a spam report on it finds its
		// reader by this (the scraper's newsletter/provider-events.ts).
		confirmProviderIds: { type: [String], default: undefined },
		// When the reader said no from a confirmation email, before they ever
		// confirmed. The form sends this address nothing more; only the link
		// that was mailed to it (or its verified account) brings it back.
		confirmRefusedAt: { type: Date },
		unsubscribedAt: { type: Date },
		// The issue whose email the reader left from, when it was one.
		unsubscribedIssueId: { type: Schema.Types.ObjectId },
		bouncedAt: { type: Date },
		complainedAt: { type: Date },
		// When the address joined the list it was imported from.
		importedCreatedAt: { type: Date },
		// Set by an import run whose admin asked for confirmation emails: the
		// newsletter's tick sends this reader one and then clears it.
		importConfirmQueuedAt: { type: Date },
	},
	{ timestamps: true }
);

newsletterSubscriberSchema.index({ email: 1 }, { unique: true });
// The readers of a send: active, with the cadence on, in id order.
newsletterSubscriberSchema.index({ status: 1, weekly: 1, _id: 1 });
newsletterSubscriberSchema.index({ status: 1, daily: 1, _id: 1 });
newsletterSubscriberSchema.index(
	{ status: 1, forYou: 1, _id: 1 },
	{ partialFilterExpression: { forYou: true } }
);
newsletterSubscriberSchema.index(
	{ userId: 1 },
	{ partialFilterExpression: { userId: { $exists: true } } }
);
// The reader a provider event of a confirmation email is about.
newsletterSubscriberSchema.index(
	{ confirmProviderIds: 1 },
	{ partialFilterExpression: { confirmProviderIds: { $exists: true } } }
);
// The readers of imports whose confirmation email the tick still sends.
newsletterSubscriberSchema.index(
	{ importConfirmQueuedAt: 1 },
	{ partialFilterExpression: { importConfirmQueuedAt: { $exists: true } } }
);
// The subscriber chart: who joined and who left, by day.
newsletterSubscriberSchema.index({ confirmedAt: 1 });
newsletterSubscriberSchema.index({ unsubscribedAt: 1 });

const NewsletterSubscriber =
	mongoose.models.NewsletterSubscriber ??
	mongoose.model("NewsletterSubscriber", newsletterSubscriberSchema);

export { NewsletterSubscriber };
