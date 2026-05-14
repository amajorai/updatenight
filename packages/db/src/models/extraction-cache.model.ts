import mongoose from "mongoose";

const { Schema } = mongoose;

const extractionCacheSchema = new Schema(
	{
		url: { type: String, required: true, unique: true },
		modelId: { type: String, required: true },
		result: { type: Schema.Types.Mixed, required: true },
		expiresAt: { type: Date, required: true },
	},
	{ timestamps: false }
);

extractionCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const ExtractionCache =
	mongoose.models.ExtractionCache ??
	mongoose.model("ExtractionCache", extractionCacheSchema);

export { ExtractionCache };
