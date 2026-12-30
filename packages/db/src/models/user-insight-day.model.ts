import mongoose from "mongoose";

const { Schema } = mongoose;

const count = { type: Number, default: 0 };

/**
 * What the posts and the profile of one person brought in on one day in
 * Singapore time: counts only, nothing about who. One small record per
 * person and day, so the Insights page never reads old views. The views,
 * viewers and shares are set once the day is over; the rest is added up as
 * it happens. Kept without expiry.
 */
const userInsightDaySchema = new Schema(
	{
		userId: { type: String, required: true },
		/** YYYY-MM-DD in Singapore time, as the view stats. */
		day: { type: String, required: true },
		postViews: count,
		profileViews: count,
		/** Different viewers of that day. Days cannot be added up. */
		viewers: count,
		shares: count,
		likes: count,
		linkClicks: count,
		sources: {
			feed: count,
			profile: count,
			search: count,
			links: count,
			newsletter: count,
			other: count,
		},
	},
	{ timestamps: false, versionKey: false }
);

userInsightDaySchema.index({ userId: 1, day: 1 }, { unique: true });

const UserInsightDay =
	mongoose.models.UserInsightDay ??
	mongoose.model("UserInsightDay", userInsightDaySchema);

/** From which day each number counts, and up to which day days are done. */
const insightStateSchema = new Schema(
	{
		_id: { type: String, required: true },
		countedSince: { type: String, required: true },
		followsSince: { type: String, default: null },
		rolledThrough: { type: String, default: null },
		viewsSince: { type: String, default: null },
	},
	{ timestamps: false, versionKey: false }
);

const InsightState =
	mongoose.models.InsightState ??
	mongoose.model("InsightState", insightStateSchema);

export { InsightState, UserInsightDay };
