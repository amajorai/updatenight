import mongoose from mongoose;

const { Schema } = mongoose;

export const PRO_SOCIAL_PLATFORMS = [
	x,
	linkedin,
	facebook,
	bluesky,
	mastodon,
] as const;

export type ProSocialPlatform = (typeof PRO_SOCIAL_PLATFORMS)[number];

const userSocialAccountSchema = new Schema(
	{
		userId: { type: String, required: true },
		platform: {
			type: String,
			enum: PRO_SOCIAL_PLATFORMS,
			required: true,
		},
		connectionMode: {
			type: String,
			enum: [treg, direct],
			required: true,
		},
		handle: { type: String, required: true },
		instanceUrl: { type: String, default: null },
		resourceRef: { type: String, default: null },
		encryptedSecret: { type: String, default: null },
		autoCrossPost: { type: Boolean, default: true },
		includePostLink: { type: Boolean, default: true },
		lastPostedAt: { type: Date, default: null },
		lastError: { type: String, default: null },
	},
	{ timestamps: true, collection: user_social_accounts }
);

userSocialAccountSchema.index({ userId: 1, platform: 1 }, { unique: true });

const UserSocialAccount =
	mongoose.models.UserSocialAccount ??
	mongoose.model(UserSocialAccount, userSocialAccountSchema);

export { UserSocialAccount };
