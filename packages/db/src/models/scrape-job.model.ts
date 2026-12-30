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
		// The last sign of life of the process that runs this job. Jobs from
		// before the field, and command line stages, have none.
		aliveAt: { type: Date },
		// What this job alone may do while it runs, such as "import:discord".
		// Taken away again once the job is over (packages/scraper job-life.ts).
		claim: { type: String },
		// Bulk pipeline: which stage ran, its counts, and when to run again
		// after every Claude subscription account hit its limit.
		stage: { type: String },
		stats: { type: Schema.Types.Mixed },
		retryAt: { type: Date },
	},
	{ timestamps: true, suppressReservedKeysWarning: true }
);

// One running job a claim, also when two starts come in the same instant.
scrapeJobSchema.index(
	{ claim: 1 },
	{
		unique: true,
		partialFilterExpression: { claim: { $type: "string" } },
	}
);

const ScrapeJob =
	mongoose.models.ScrapeJob ?? mongoose.model("ScrapeJob", scrapeJobSchema);

export { ScrapeJob };
