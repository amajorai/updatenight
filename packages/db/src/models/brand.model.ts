import mongoose from "mongoose";

const { Schema } = mongoose;

const brandSchema = new Schema(
	{
		name: { type: String, required: true },
		slug: { type: String, required: true, unique: true },
		website: { type: String },
		logo: { type: String },
		description: { type: String },
		verified: { type: Boolean, default: false },
		// "domain" when the badge came from a proved domain of the team that
		// runs the page (DomainVerification); then it goes again when the proof
		// goes. Unset when an admin set the badge.
		verifiedBy: { type: String, enum: ["domain"] },
		// The proved domain the page's website is on, shown next to the badge.
		verifiedDomain: { type: String },
		orgId: { type: String },
		// Set on a brand that publishes news: the address its stories come
		// from, as outletOf() in the scraper names it ("techcrunch.com",
		// "x.com/openai", "youtube.com/@openai"). One brand per address.
		outletKey: { type: String },
		// "news" on a brand the news linker created for an outlet; unset on a
		// brand that came in with a tool. The publishers list uses it to tell
		// tool makers from news outlets.
		createdFrom: { type: String, enum: ["news"] },
	},
	{ timestamps: true }
);

// Partial, so the brands without a key never clash; mongoose builds it on
// start like the other indexes of this model.
brandSchema.index(
	{ outletKey: 1 },
	{ unique: true, partialFilterExpression: { outletKey: { $type: "string" } } }
);

const Brand = mongoose.models.Brand ?? mongoose.model("Brand", brandSchema);

export { Brand };
