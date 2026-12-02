import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * A tool the automatic scrape saw trending (GitHub trending, Show HN) and
 * the outcome of its YouTube check. One document per canonical URL; a tool
 * that has not qualified yet is checked again on later runs until it is
 * too old to count as trending. Written by packages/scraper/src/auto.
 */
const videoSchema = new Schema(
	{
		id: { type: String, required: true },
		title: { type: String, required: true },
		channelId: { type: String },
		channelName: { type: String },
	},
	{ _id: false }
);

const trendingCandidateSchema = new Schema(
	{
		url: { type: String, required: true },
		name: { type: String, required: true },
		owner: { type: String },
		description: { type: String },
		/** Where it was seen: "github-trending" or "show-hn". */
		source: { type: String, required: true },
		/** Stars this week on GitHub trending, or points on Show HN. */
		signal: { type: Number, default: 0 },
		firstSeenAt: { type: Date, required: true },
		lastSeenAt: { type: Date, required: true },
		checkedAt: { type: Date },
		checks: { type: Number, default: 0 },
		/** The YouTube search that was run, or unset when the name is too generic. */
		query: { type: String },
		videosFound: { type: Number, default: 0 },
		channels: { type: Number, default: 0 },
		/** Matching videos left out because their channel covers every trending repo. */
		roundupVideos: { type: Number, default: 0 },
		videos: { type: [videoSchema], default: [] },
		/** "waiting", "qualified", "rejected" (too old without enough videos), "known" (already in the catalog), "generic" (name too common to search). */
		state: {
			type: String,
			enum: ["waiting", "qualified", "rejected", "known", "generic"],
			default: "waiting",
		},
		qualifiedAt: { type: Date },
		lastError: { type: String },
	},
	{ timestamps: true }
);

trendingCandidateSchema.index({ url: 1 }, { unique: true });
trendingCandidateSchema.index({ state: 1, lastSeenAt: -1 });

const TrendingCandidate =
	mongoose.models.TrendingCandidate ??
	mongoose.model("TrendingCandidate", trendingCandidateSchema);

export { TrendingCandidate };
