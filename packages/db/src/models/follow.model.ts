import { FOLLOW_TARGET_KINDS } from "@updatenight/types";
import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One follow: a signed-in user follows a person (target id = the profile's
 * user id), a publisher (the brand id), a tag (its one form, see canonicalTag)
 * or a category (its slug). Unfollowing deletes it.
 */
const followSchema = new Schema(
	{
		followerId: { type: String, required: true },
		targetKind: { type: String, enum: FOLLOW_TARGET_KINDS, required: true },
		targetId: { type: String, required: true },
		/** Since when the follower gets a daily summary of this topic. */
		dailySince: { type: Date },
	},
	{ timestamps: { createdAt: true, updatedAt: false } }
);

// One follow per user and target.
followSchema.index(
	{ followerId: 1, targetKind: 1, targetId: 1 },
	{ unique: true }
);
// The followers of a target, newest first, and their count.
followSchema.index({ targetKind: 1, targetId: 1, createdAt: -1 });
// What a user follows, newest first.
followSchema.index({ followerId: 1, createdAt: -1 });
// Who gets a daily summary of a topic.
followSchema.index(
	{ dailySince: 1 },
	{ partialFilterExpression: { dailySince: { $type: "date" } } }
);

const Follow = mongoose.models.Follow ?? mongoose.model("Follow", followSchema);

export type FollowRecord = mongoose.InferSchemaType<typeof followSchema> & {
	_id: mongoose.Types.ObjectId;
	createdAt: Date;
};

export { Follow };
