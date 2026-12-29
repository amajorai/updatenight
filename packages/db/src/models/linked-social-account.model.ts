import { SOCIAL_LINK_PLATFORMS } from "@updatenight/types/social-links";
import mongoose from "mongoose";

const { Schema } = mongoose;

// An account on another network that a member linked. The sign-in is stored
// sealed by the API and never read anywhere else.
const linkedSocialAccountSchema = new Schema(
	{
		userId: { type: String, required: true },
		platform: { type: String, enum: SOCIAL_LINK_PLATFORMS, required: true },
		// The account on its network, the same after an unlink and a new link:
		// "bluesky:<did>" or "mastodon:<origin>:<id>".
		accountKey: { type: String, required: true },
		handle: { type: String, required: true },
		profileUrl: { type: String, required: true },
		origin: { type: String, required: true },
		sealedSecret: { type: String, required: true },
		needsRelink: { type: Boolean, default: false },
		selected: { type: Boolean, default: true },
	},
	{ timestamps: true, collection: "linked_social_accounts" }
);

linkedSocialAccountSchema.index({ userId: 1, accountKey: 1 }, { unique: true });

const LinkedSocialAccount =
	mongoose.models.LinkedSocialAccount ??
	mongoose.model("LinkedSocialAccount", linkedSocialAccountSchema);

export { LinkedSocialAccount };
