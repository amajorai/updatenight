import mongoose from "mongoose";

const { Schema } = mongoose;

const sponsorshipSchema = new Schema(
	{
		entryId: { type: Schema.Types.ObjectId, ref: "Entry", required: false },
		startsAt: { type: Date },
		endsAt: { type: Date },
		slot: {
			type: String,
			enum: [
				"starter",
				"newsletter",
				"platinum",
				"spotlight",
				// Paid positions of a deal (DEAL_SLOT_TIERS in the config package).
				"deal-featured",
				"deal-hero",
				"deal-pass",
			],
			required: true,
		},
		// The kind of entry a category placement is for. Slots of such a
		// placement are counted per kind.
		kind: { type: String },
		status: {
			type: String,
			enum: ["pending", "active", "canceled", "expired"],
			default: "pending",
		},
		// An admin ended it. A late event of the same Polar subscription must
		// not start it again.
		stoppedByAdmin: { type: Boolean },
		// Who started a checkout that is not paid yet, as a short-lived code: the
		// last place is held for others, not for the buyer who comes back to it.
		heldBy: { type: String },
		polarSubscriptionId: { type: String },
		polarOrderId: { type: String },
		polarCustomerId: { type: String },
		buyerEmail: { type: String },
		companyName: { type: String },
		websiteUrl: { type: String },
		logoUrl: { type: String },
		ctaText: { type: String },
		ctaUrl: { type: String },
		adCopy: { type: String },
		onboardToken: { type: String, unique: true, sparse: true },
		// Deal slots only. All four are written by the server when the
		// checkout starts, from the merchant's signed link; the payment
		// webhook reads them from here and never from the payment event.
		dealId: { type: Schema.Types.ObjectId, ref: "Deal" },
		campaignId: { type: Schema.Types.ObjectId, ref: "Campaign" },
		merchantContactId: { type: Schema.Types.ObjectId, ref: "MerchantContact" },
		merchantUrl: { type: String },
		// The countries of a hero deal, for the count of hero slots per country.
		countries: { type: [String], default: undefined },
		// Set when a paid deal slot could not be given (hero slots full, deal
		// gone), so an admin refunds or assigns it by hand.
		dealNote: { type: String },
	},
	{ timestamps: true }
);

sponsorshipSchema.index({ slot: 1, status: 1, kind: 1, endsAt: 1 });
sponsorshipSchema.index({ entryId: 1, status: 1 });
sponsorshipSchema.index({ status: 1, endsAt: 1 });
// Hero slots of a campaign, counted per country.
sponsorshipSchema.index(
	{ campaignId: 1, slot: 1, status: 1 },
	{ sparse: true }
);

const Sponsorship =
	mongoose.models.Sponsorship ??
	mongoose.model("Sponsorship", sponsorshipSchema);

export { Sponsorship };
