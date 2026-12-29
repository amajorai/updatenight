import {
	DEAL_COUNTRY_PATTERN,
	DEAL_FEATURED_TIERS,
	DEAL_KINDS,
	DEAL_SOURCES,
	DEAL_STATUSES,
} from "@updatenight/types/deals";
import mongoose from "mongoose";

const { Schema } = mongoose;

const MAX_DISCOUNT_PERCENT = 100;

const dealSchema = new Schema(
	{
		campaignId: {
			type: Schema.Types.ObjectId,
			ref: "Campaign",
			required: true,
		},
		// The catalog entry of the merchant, when it has one.
		entryId: { type: Schema.Types.ObjectId, ref: "Entry" },
		merchantName: { type: String, required: true },
		merchantUrl: { type: String, required: true },
		kind: { type: String, enum: DEAL_KINDS, required: true },
		// A catalog category slug, for the category filter of /deals.
		category: { type: String },
		// ISO 3166 alpha-2 codes, or "WW" for worldwide.
		countries: {
			type: [{ type: String, match: DEAL_COUNTRY_PATTERN }],
			default: [],
		},
		headline: { type: String, required: true },
		discountPercent: { type: Number, min: 0, max: MAX_DISCOUNT_PERCENT },
		code: { type: String },
		dealUrl: { type: String, required: true },
		affiliateUrl: { type: String },
		startsAt: { type: Date, required: true },
		endsAt: { type: Date, required: true },
		source: { type: String, enum: DEAL_SOURCES, required: true },
		// The account of the member that proposed it (source "member").
		proposedBy: { type: String },
		// The page the scraper found the deal on.
		sourcePageUrl: { type: String },
		status: { type: String, enum: DEAL_STATUSES, default: "draft" },
		publishedAt: { type: Date },
		// Set when an admin rejects a deal. The row stays, so the scraper
		// finds it by dealUrl and does not put it back in the queue.
		rejectedAt: { type: Date },
		featured: { type: String, enum: DEAL_FEATURED_TIERS, default: "none" },
		// The sponsorship that paid for the featured position.
		sponsorshipId: { type: Schema.Types.ObjectId, ref: "Sponsorship" },
		clicks: { type: Number, default: 0 },
	},
	{ timestamps: true }
);

// The /deals list: published deals of a campaign in a country.
dealSchema.index({ campaignId: 1, status: 1, countries: 1 });
// One deal per link and campaign; the scraper and the form upsert on it.
dealSchema.index({ campaignId: 1, dealUrl: 1 }, { unique: true });
// The calendar job: published deals past their end.
dealSchema.index({ status: 1, endsAt: 1 });
dealSchema.index({ entryId: 1 }, { sparse: true });
// A member's own proposals, and how many it made for a campaign.
dealSchema.index(
	{ proposedBy: 1, campaignId: 1 },
	{ partialFilterExpression: { proposedBy: { $exists: true } } }
);

const Deal = mongoose.models.Deal ?? mongoose.model("Deal", dealSchema);

export { Deal };
