import {
	NEWS_CATEGORIES,
	NEWS_IMAGE_SKIPS,
	NEWS_IMAGE_SOURCES,
	NEWS_MEDIA_KINDS,
} from "@updatenight/types/news";
import mongoose from "mongoose";
import {
	newsCompiledSchema,
	newsCompileStateSchema,
} from "./news-compiled.schema.ts";

const { Schema } = mongoose;

const newsSchema = new Schema(
	{
		title: { type: String, required: true },
		summary: { type: String, required: true },
		sourceUrl: { type: String, required: true },
		// The canonical source URL of a story the scraper wrote: one story per
		// URL, even when two runs write it at once. Unset on stories from the
		// admin form and on stories written before the key existed.
		sourceKey: { type: String },
		sourceName: { type: String, required: true },
		// The outlet the story comes from, as a publisher profile. Set by the
		// news linker from sourceUrl; unset when the address names no outlet.
		brandId: { type: Schema.Types.ObjectId, ref: "Brand" },
		postedAt: { type: Date, required: true },
		ingestedAt: { type: Date, required: true },
		topics: { type: [String], default: [] },
		relatedEntries: {
			type: [{ type: Schema.Types.ObjectId, ref: "Entry" }],
			default: [],
		},
		// "archived": a repeat of another story, kept for its links and views.
		status: {
			type: String,
			enum: ["draft", "published", "archived"],
			default: "draft",
		},
		// On an archived repeat: the story it was merged into.
		duplicateOf: { type: Schema.Types.ObjectId, ref: "News" },
		// Other outlets that covered the same story, shown as "Also covered
		// by" on the story page. One per outlet.
		extraSources: {
			type: [
				{
					_id: false,
					url: { type: String, required: true },
					name: { type: String, required: true },
					postedAt: { type: Date },
				},
			],
			default: undefined,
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
					"feed",
					"trending",
				],
			},
			ref: { type: String },
		},
		// Our own article, compiled by AI from several sources of the story,
		// and what the compiler remembers of the story (never sent out).
		compiled: { type: newsCompiledSchema, default: undefined },
		compileState: {
			type: newsCompileStateSchema,
			default: undefined,
			select: false,
		},
		whyItMatters: { type: String },
		impact: { type: String },
		sentiment: {
			type: String,
			enum: ["positive", "neutral", "negative", "controversial"],
		},
		category: { type: String, enum: NEWS_CATEGORIES },
		keyTakeaways: { type: [String], default: [] },
		// Opens of the story page, kept by recordContentView.
		viewCount: { type: Number, default: 0 },
		uniqueViewCount: { type: Number, default: 0 },
		tweetableInsight: { type: String },
		relatedTech: { type: [String], default: [] },
		aiProcessed: { type: Boolean, default: false },
		aiModel: { type: String },
		aiProcessedAt: { type: Date },
		// The story's picture: an absolute https URL of our own copy in storage.
		image: { type: String },
		imageSource: { type: String, enum: NEWS_IMAGE_SOURCES },
		// When the picture was last looked for, so the image stage can resume,
		// and why none was kept.
		imageCheckedAt: { type: Date },
		imageSkip: { type: String, enum: NEWS_IMAGE_SKIPS },
		// The address the picture was taken from. A site that gives the same
		// picture to 5 or more stories gives its default, not a story picture.
		imageOrigin: { type: String },
		// Every picture and video of the story, first one first (images are
		// our own copies, videos and embeds play from the source). Unset on
		// stories stored before this; `image` is then the only picture.
		media: {
			type: [
				{
					_id: false,
					kind: { type: String, enum: NEWS_MEDIA_KINDS, required: true },
					url: { type: String, required: true },
					poster: { type: String },
					width: { type: Number },
					height: { type: Number },
					alt: { type: String },
				},
			],
			default: undefined,
		},
		// When the source was last read for its whole list of pictures and
		// videos. Unset on stories stored before; `bulk media-backfill` reads
		// those.
		mediaCheckedAt: { type: Date },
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
// The stories of one topic, newest first (GET /news?topic=, the tag pages).
newsSchema.index({ topics: 1, status: 1, postedAt: -1 });
// The stories of one outlet, newest first (`GET /api/brands/:slug/news`).
newsSchema.index({ brandId: 1, status: 1, postedAt: -1 });
// Partial, so the stories without a key never clash; mongoose builds it on
// start like the other indexes of this model.
newsSchema.index(
	{ sourceKey: 1 },
	{ unique: true, partialFilterExpression: { sourceKey: { $type: "string" } } }
);

newsSchema.index(
	{ duplicateOf: 1 },
	{ partialFilterExpression: { duplicateOf: { $exists: true } } }
);

const News = mongoose.models.News ?? mongoose.model("News", newsSchema);

export { News };
