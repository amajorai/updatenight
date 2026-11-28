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
				enum: [
					"discord",
					"telegram",
					"github",
					"text-paste",
					"manual",
					"agent",
				],
			},
			ref: { type: String },
		},
		whyItMatters: { type: String },
		impact: { type: String },
		sentiment: {
			type: String,
			enum: ["positive", "neutral", "negative", "controversial"],
		},
		category: {
			type: String,
			enum: [
				"launch",
				"research",
				"acquisition",
				"update",
				"deprecation",
				"funding",
				"community",
				"other",
			],
		},
		keyTakeaways: { type: [String], default: [] },
		tweetableInsight: { type: String },
		relatedTech: { type: [String], default: [] },
		aiProcessed: { type: Boolean, default: false },
		aiModel: { type: String },
		aiProcessedAt: { type: Date },
	},
	{ timestamps: true }
);

// The text index behind the keyword search of the news archive
// (`GET /api/news?q=`). See ENTRY_TEXT_INDEX for how a change reaches an
// existing database.
export const NEWS_TEXT_INDEX = {
	fields: { title: "text", summary: "text", topics: "text" },
	weights: { title: 10, topics: 5, summary: 1 },
} as const;
newsSchema.index(NEWS_TEXT_INDEX.fields, { weights: NEWS_TEXT_INDEX.weights });
newsSchema.index({ status: 1, postedAt: -1 });

const News = mongoose.models.News ?? mongoose.model("News", newsSchema);

export { News };
