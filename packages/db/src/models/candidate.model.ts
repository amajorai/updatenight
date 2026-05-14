import mongoose from "mongoose";

const { Schema } = mongoose;

const candidateSchema = new Schema(
	{
		jobId: { type: Schema.Types.ObjectId, ref: "ScrapeJob", required: true },
		name: { type: String, required: true },
		tagline: { type: String, required: true },
		homepageUrl: { type: String, required: true },
		kind: {
			type: String,
			enum: ["tool", "skill", "mcp"],
			required: true,
		},
		confidence: { type: Number, required: true },
		rawData: { type: Schema.Types.Mixed, default: {} },
		status: {
			type: String,
			enum: ["pending", "approved", "rejected"],
			default: "pending",
		},
		rejectionReason: { type: String },
		sourceDate: { type: Date },
	},
	{ timestamps: true }
);

candidateSchema.index(
	{ homepageUrl: 1, status: 1 },
	{
		unique: true,
		partialFilterExpression: { status: { $in: ["pending", "approved"] } },
	}
);

const Candidate =
	mongoose.models.Candidate ?? mongoose.model("Candidate", candidateSchema);

export { Candidate };
