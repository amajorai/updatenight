import {
	CROSS_POST_STATUSES,
	SOCIAL_LINK_PLATFORMS,
} from "@updatenight/types/social-links";
import mongoose from "mongoose";

const { Schema } = mongoose;

// One post on its way to one linked account. The unique key is what keeps a
// post from being sent there twice, with any number of servers.
const crossPostJobSchema = new Schema(
	{
		postId: { type: String, required: true },
		accountKey: { type: String, required: true },
		userId: { type: String, required: true },
		platform: { type: String, enum: SOCIAL_LINK_PLATFORMS, required: true },
		handle: { type: String, required: true },
		status: { type: String, enum: CROSS_POST_STATUSES, default: "queued" },
		attempts: { type: Number, default: 0 },
		nextAttemptAt: { type: Date, required: true },
		// The server that sends it now, and until when it may.
		leaseToken: { type: String, default: null },
		leaseUntil: { type: Date, default: null },
		// True from right before the post request: an attempt that ends without
		// an answer after this may have gone through.
		posting: { type: Boolean, default: false },
		// An earlier attempt may have gone through.
		maybeSent: { type: Boolean, default: false },
		reason: { type: String, default: null },
		externalUrl: { type: String, default: null },
	},
	{ timestamps: true, collection: "cross_post_jobs" }
);

crossPostJobSchema.index({ postId: 1, accountKey: 1 }, { unique: true });
crossPostJobSchema.index({ status: 1, nextAttemptAt: 1 });
crossPostJobSchema.index({ status: 1, leaseUntil: 1 });
crossPostJobSchema.index({ userId: 1, createdAt: -1 });

const CrossPostJob =
	mongoose.models.CrossPostJob ??
	mongoose.model("CrossPostJob", crossPostJobSchema);

export { CrossPostJob };
