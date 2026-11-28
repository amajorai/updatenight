import {
	CATALOG_ENTRY_KINDS,
	COMPONENT_DEMO_IDS,
	COVER_SOURCES,
} from "@updatenight/types/entry";
import mongoose from "mongoose";

const { Schema } = mongoose;

const componentPreviewSchema = new Schema(
	{
		type: {
			type: String,
			enum: ["demo", "image", "video"],
			required: true,
		},
		demoId: {
			type: String,
			enum: COMPONENT_DEMO_IDS,
		},
		url: { type: String },
	},
	{ _id: false }
);

const entrySchema = new Schema(
	{
		kind: {
			type: String,
			enum: CATALOG_ENTRY_KINDS,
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
		// Where the cover (ogImage and the first screenshot) came from, and
		// when the covers stage last checked it. Old documents have neither.
		coverSource: { type: String, enum: COVER_SOURCES },
		coverCheckedAt: { type: Date },
		body: {
			overview: { type: String },
			useCases: { type: String },
			keyFeatures: { type: [String], default: [] },
			limitations: { type: String },
			gettingStarted: { type: String },
		},
		sponsored: { type: Boolean, default: false },
		sponsoredUntil: { type: Date },
		// End of a running category placement. Set and cleared together with
		// the two fields above from the sponsorships of the entry, never by a
		// request.
		categorySponsorUntil: { type: Date },
		featured: { type: Boolean, default: false },
		status: {
			type: String,
			enum: ["draft", "published", "archived"],
			default: "draft",
		},
		source: {
			kind: {
				type: String,
				enum: [
					"github",
					"discord",
					"telegram",
					"text-paste",
					"component-library",
					"manual",
				],
			},
			ref: { type: String },
		},
		brandId: { type: mongoose.Schema.Types.ObjectId, ref: "Brand" },
		parentLibraryId: {
			type: Schema.Types.ObjectId,
			ref: "Entry",
		},
		componentLibrarySlug: { type: String },
		componentSlug: { type: String },
		componentPreview: { type: componentPreviewSchema, default: undefined },
		priceEstimate: { type: String },
		addedBy: { type: String },
		publishedAt: { type: Date },
		sharedAt: { type: Date },
		aiProcessed: { type: Boolean, default: false },
		aiModel: { type: String },
		aiProcessedAt: { type: Date },
		viewCount: { type: Number, default: 0 },
		uniqueViewCount: { type: Number, default: 0 },
	},
	{ timestamps: true }
);

entrySchema.index({ kind: 1, slug: 1 }, { unique: true });
entrySchema.index(
	{ kind: 1, parentLibraryId: 1, componentSlug: 1 },
	{
		unique: true,
		partialFilterExpression: { kind: "component" },
	}
);
entrySchema.index({ kind: 1, status: 1, publishedAt: -1 });
// The sponsored row of a kind page: only entries with a category placement.
entrySchema.index(
	{ kind: 1, categorySponsorUntil: 1 },
	{ partialFilterExpression: { categorySponsorUntil: { $exists: true } } }
);
entrySchema.index({ status: 1, publishedAt: -1 });
entrySchema.index({ status: 1, kind: 1, categories: 1, publishedAt: -1 });
entrySchema.index({ brandId: 1, status: 1, publishedAt: -1 });
entrySchema.index({ kind: 1, componentLibrarySlug: 1, status: 1 });
entrySchema.index({ viewCount: -1 });
entrySchema.index({ categories: 1 });
entrySchema.index({ tags: 1 });
// The text index behind keyword search. A hit in the name counts ten times a
// hit in the description. MongoDB keeps one text index per collection and
// does not change the weights of an index that exists, so on an existing
// database a change here is applied by `scripts/sync-text-indexes.ts`, never
// by a request.
export const ENTRY_TEXT_INDEX = {
	fields: {
		name: "text",
		tagline: "text",
		description: "text",
		categories: "text",
		tags: "text",
	},
	weights: { name: 10, tags: 5, categories: 4, tagline: 3, description: 1 },
} as const;
entrySchema.index(ENTRY_TEXT_INDEX.fields, {
	weights: ENTRY_TEXT_INDEX.weights,
});

const Entry = mongoose.models.Entry ?? mongoose.model("Entry", entrySchema);

export type EntryDocument = mongoose.HydratedDocument<
	mongoose.InferSchemaType<typeof entrySchema>
>;
export { Entry };
