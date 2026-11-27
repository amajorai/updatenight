import mongoose from "mongoose";

const { Schema } = mongoose;

const scrapeJobSchema = new Schema(
	{
		status: {
			type: String,
			enum: ["queued", "running", "done", "failed"],
			default: "queued",
		},
		sourceKind: { type: String, required: true },
		inputSize: { type: Number, default: 0 },
		extractedCount: { type: Number, default: 0 },
		errors: { type: [String], default: [] },
		completedAt: { type: Date },
		// Bulk pipeline: which stage ran, its counts, and when to run again
		// after every Claude subscription account hit its limit.
		stage: { type: String },
		stats: { type: Schema.Types.Mixed },
		retryAt: { type: Date },
	},
	{ timestamps: true, suppressReservedKeysWarning: true }
);

const ScrapeJob =
	mongoose.models.ScrapeJob ?? mongoose.model("ScrapeJob", scrapeJobSchema);

export { ScrapeJob };
