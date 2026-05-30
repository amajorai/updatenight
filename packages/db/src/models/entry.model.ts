import mongoose from "mongoose";

const { Schema } = mongoose;

const entrySchema = new Schema(
	{
		kind: {
			type: String,
			enum: ["tool", "skill", "mcp"],
			required: true,
		},
		slug: { type: String, required: true },
		name: { type: String, required: true },
		tagline: { type: String, default: "" },
		description: { type: String, default: "" },
		homepageUrl: { type: String, required: true },
		repoUrl: { type: String },
		docsUrl: { type: String },
		installSnippet: { type: String },
		categories: { type: [String], default: [] },
		tags: { type: [String], default: [] },
		pricing: {
			type: String,
			enum: ["free", "freemium", "paid", "open-source", "unknown"],
			default: "unknown",
		},
		pricingNotes: { type: String },
		discountCode: { type: String },
		discountValue: { type: String },
		screenshots: { type: [String], default: [] },
		ogImage: { type: String },
		body: {
			overview: { type: String },
			useCases: { type: String },
			keyFeatures: { type: [String], default: [] },
			limitations: { type: String },
			gettingStarted: { type: String },
		},
		sponsored: { type: Boolean, default: false },
		sponsoredUntil: { type: Date },
		featured: { type: Boolean, default: false },
		status: {
			type: String,
			enum: ["draft", "published", "archived"],
			default: "draft",
		},
		source: {
			kind: {
				type: String,
				enum: ["github", "discord", "text-paste", "manual"],
			},
			ref: { type: String },
		},
		brandId: { type: mongoose.Schema.Types.ObjectId, ref: "Brand" },
		priceEstimate: { type: String },
		addedBy: { type: String },
		publishedAt: { type: Date },
		aiProcessed: { type: Boolean, default: false },
		aiModel: { type: String },
		aiProcessedAt: { type: Date },
		viewCount: { type: Number, default: 0 },
		uniqueViewCount: { type: Number, default: 0 },
	},
	{ timestamps: true }
);

entrySchema.index({ kind: 1, slug: 1 }, { unique: true });
entrySchema.index({ kind: 1, status: 1, publishedAt: -1 });
entrySchema.index({ viewCount: -1 });
entrySchema.index({ categories: 1 });
entrySchema.index({ tags: 1 });
entrySchema.index({
	name: "text",
	tagline: "text",
	description: "text",
	categories: "text",
	tags: "text",
});

const Entry = mongoose.models.Entry ?? mongoose.model("Entry", entrySchema);

export { Entry };
