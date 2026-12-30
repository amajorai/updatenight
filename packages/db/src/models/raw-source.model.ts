import mongoose from "mongoose";

const { Schema } = mongoose;

const triageSchema = new Schema(
	{
		type: {
			type: String,
			enum: ["catalog", "news", "skip"],
			required: true,
		},
		kind: {
			type: String,
			enum: ["tool", "skill", "mcp", "component-library", "component"],
		},
		skipReason: { type: String },
		// Set when the extract stage corrected the kind triage chose.
		kindCorrection: { type: String },
		model: { type: String },
		at: { type: Date },
	},
	{ _id: false }
);

const rawSourceSchema = new Schema(
	{
		kind: {
			type: String,
			enum: [
				"github",
				"discord",
				"text-paste",
				"manual",
				"url",
				"telegram",
				"component-library",
				"feed",
				"reference",
				"trending",
			],
			required: true,
		},
		ref: { type: String },
		url: { type: String },
		rawText: { type: String },
		rawPayload: { type: Schema.Types.Mixed },
		processed: { type: Boolean, default: false },
		sourceDate: { type: Date },
		// Bulk pipeline state (packages/scraper/src/bulk).
		triage: { type: triageSchema, default: undefined },
		entryId: { type: Schema.Types.ObjectId, ref: "Entry" },
		newsId: { type: Schema.Types.ObjectId, ref: "News" },
		attempts: { type: Number, default: 0 },
		lastError: { type: String },
		failed: { type: Boolean, default: false },
		mergedInto: { type: Schema.Types.ObjectId, ref: "RawSource" },
	},
	{ timestamps: true }
);

rawSourceSchema.index({ kind: 1, url: 1 }, { unique: true, sparse: true });
rawSourceSchema.index({ "triage.type": 1, processed: 1 });

const RawSource =
	mongoose.models.RawSource ?? mongoose.model("RawSource", rawSourceSchema);

export { RawSource };
