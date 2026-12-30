import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * What a signed-in person did with one card, as For you learns from it.
 * Likes, replies, saves and entry page views are read from their own
 * collections; this keeps the rest: cards opened, cards read for a while,
 * shares, and the two card actions ("more like this", "not interested").
 */
export const FEED_SIGNAL_ACTIONS = [
	"open",
	"dwell",
	"share",
	"more-like-this",
	"not-interested",
] as const;

export const FEED_SIGNAL_TARGETS = ["entry", "news", "post"] as const;

const feedSignalSchema = new Schema(
	{
		userId: { type: String, required: true },
		action: { type: String, enum: FEED_SIGNAL_ACTIONS, required: true },
		targetType: { type: String, enum: FEED_SIGNAL_TARGETS, required: true },
		targetId: { type: String, required: true },
		surface: { type: String },
	},
	{ timestamps: true, versionKey: false }
);

// The newest signals of one person, which For you reads on every load.
feedSignalSchema.index({ userId: 1, createdAt: -1 });
// One card action per person and card: a second one replaces the first.
feedSignalSchema.index({ userId: 1, targetType: 1, targetId: 1, action: 1 });
// The shares of a person's posts, for their Insights page.
feedSignalSchema.index(
	{ targetId: 1, createdAt: 1 },
	{ partialFilterExpression: { action: "share" } }
);
// Old taste fades: signals go after 180 days.
feedSignalSchema.index({ createdAt: 1 }, { expireAfterSeconds: 15_552_000 });

const FeedSignal =
	mongoose.models.FeedSignal ?? mongoose.model("FeedSignal", feedSignalSchema);

export type FeedSignalRecord = mongoose.InferSchemaType<
	typeof feedSignalSchema
> & { _id: mongoose.Types.ObjectId };

export { FeedSignal };
