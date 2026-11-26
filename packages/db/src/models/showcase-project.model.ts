import mongoose from "mongoose";

const { Schema } = mongoose;

const showcaseProjectSchema = new Schema(
	{
		ownerId: { type: String, required: true, index: true },
		ownerHandle: { type: String, required: true },
		ownerName: { type: String, required: true },
		ownerPublic: { type: Boolean, required: true, default: true },
		title: { type: String, required: true, trim: true, maxlength: 100 },
		tagline: { type: String, required: true, trim: true, maxlength: 180 },
		description: { type: String, required: true, trim: true, maxlength: 2400 },
		type: {
			type: String,
			enum: ["app", "tool", "website", "open-source"],
			required: true,
		},
		category: { type: String, required: true, trim: true, maxlength: 48 },
		tags: { type: [String], default: [] },
		coverStyle: {
			type: String,
			enum: ["violet", "orange", "mint", "blue"],
			default: "violet",
		},
		demoUrl: { type: String },
		sourceUrl: { type: String },
		status: {
			type: String,
			enum: ["published", "hidden"],
			default: "published",
		},
	},
	{ timestamps: true }
);

showcaseProjectSchema.index({ status: 1, ownerPublic: 1, createdAt: -1 });
showcaseProjectSchema.index({ ownerId: 1, status: 1, createdAt: -1 });
showcaseProjectSchema.index({
	category: 1,
	status: 1,
	ownerPublic: 1,
	createdAt: -1,
});

const ShowcaseProject =
	mongoose.models.ShowcaseProject ??
	mongoose.model("ShowcaseProject", showcaseProjectSchema);

export type ShowcaseProjectRecord = mongoose.InferSchemaType<
	typeof showcaseProjectSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { ShowcaseProject };
