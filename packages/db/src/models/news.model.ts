import mongoose from "mongoose";

const { Schema } = mongoose;

const newsSchema = new Schema(
	{
		title: { type: String, required: true },
		summary: { type: String, required: true },
		sourceUrl: { type: String, required: true },
		sourceName: { type: String, required: true },
		postedAt: { type: Date, required: true },
		ingestedAt: { type: Date, required: true },
		topics: { type: [String], default: [] },
		relatedEntries: {
			type: [{ type: Schema.Types.ObjectId, ref: "Entry" }],
			default: [],
		},
		status: {
			type: String,
			enum: ["draft", "published"],
			default: "draft",
		},
		source: {
			kind: {
				type: String,
				enum: ["telegram", "text-paste", "manual", "agent"],
			},
			ref: { type: String },
		},
	},
	{ timestamps: true }
);

const News = mongoose.models.News ?? mongoose.model("News", newsSchema);

export { News };
