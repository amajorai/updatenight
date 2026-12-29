import mongoose from "mongoose";

const { Schema } = mongoose;

/** What a post led to: an open of its author's profile, or a new follow. */
export const POST_VISIT_KINDS = ["profile", "follow"] as const;
export type PostVisitKind = (typeof POST_VISIT_KINDS)[number];

/**
 * How many profile visits or follows one post brought its author in one
 * hour: counts only, nothing about who. Kept without expiry, like the
 * follows per day.
 */
const postVisitSchema = new Schema(
	{
		postId: { type: Schema.Types.ObjectId, required: true },
		kind: { type: String, enum: POST_VISIT_KINDS, required: true },
		/** The start of the hour. */
		hour: { type: Date, required: true },
		count: { type: Number, default: 0 },
	},
	{ timestamps: false }
);

postVisitSchema.index({ postId: 1, kind: 1, hour: 1 }, { unique: true });
// The first hour that was counted: a post from before it has no fair number.
postVisitSchema.index({ hour: 1 });

const PostVisit =
	mongoose.models.PostVisit ?? mongoose.model("PostVisit", postVisitSchema);

export { PostVisit };
