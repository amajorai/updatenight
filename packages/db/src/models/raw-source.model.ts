import mongoose from "mongoose";

const { Schema } = mongoose;

const rawSourceSchema = new Schema(
	{
		kind: {
			type: String,
			enum: [
				"github",
				"discord",
				"text-paste",
				"url",
				"telegram",
				"component-library",
			],
			required: true,
		},
		ref: { type: String },
		url: { type: String },
		rawText: { type: String },
		rawPayload: { type: Schema.Types.Mixed },
		processed: { type: Boolean, default: false },
		sourceDate: { type: Date },
	},
	{ timestamps: true }
);

rawSourceSchema.index({ kind: 1, url: 1 }, { unique: true, sparse: true });

const RawSource =
	mongoose.models.RawSource ?? mongoose.model("RawSource", rawSourceSchema);

export { RawSource };
