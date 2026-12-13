import { FOLLOW_TARGET_KINDS } from "@updatenight/types";
import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * The new follows and unfollows of one person or publisher on one day in
 * Singapore time: counts only, nothing about who. A follow record is deleted
 * on unfollow, so these days are what lets the follower chart go back in
 * time truthfully. Kept without expiry.
 */
const followDaySchema = new Schema(
	{
		targetKind: { type: String, enum: FOLLOW_TARGET_KINDS, required: true },
		targetId: { type: String, required: true },
		/** YYYY-MM-DD in Singapore time, as the view stats. */
		day: { type: String, required: true },
		follows: { type: Number, default: 0 },
		unfollows: { type: Number, default: 0 },
	},
	{ timestamps: false }
);

followDaySchema.index({ targetKind: 1, targetId: 1, day: 1 }, { unique: true });

const FollowDay =
	mongoose.models.FollowDay ?? mongoose.model("FollowDay", followDaySchema);

export type FollowDayRecord = mongoose.InferSchemaType<
	typeof followDaySchema
> & { _id: mongoose.Types.ObjectId };

export { FollowDay };
