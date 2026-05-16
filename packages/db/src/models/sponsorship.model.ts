import mongoose from "mongoose";

const { Schema } = mongoose;

const sponsorshipSchema = new Schema(
	{
		entryId: { type: Schema.Types.ObjectId, ref: "Entry", required: false },
		startsAt: { type: Date },
		endsAt: { type: Date },
		slot: {
			type: String,
			enum: ["starter", "newsletter", "platinum", "spotlight"],
			required: true,
		},
		status: {
			type: String,
			enum: ["pending", "active", "canceled", "expired"],
			default: "pending",
		},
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
	},
	{ timestamps: true }
);

const Sponsorship =
	mongoose.models.Sponsorship ??
	mongoose.model("Sponsorship", sponsorshipSchema);

export { Sponsorship };
