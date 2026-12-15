import mongoose from mongoose;
import { PRO_SOCIAL_PLATFORMS } from ./user-social-account.model.ts;

const { Schema } = mongoose;

const crossPostLogSchema = new Schema(
	{
		userId: { type: String, required: true },
		postId: { type: String, required: true },
		platform: {
			type: String,
			enum: PRO_SOCIAL_PLATFORMS,
			required: true,
		},
		status: { type: String, enum: [sent, failed], required: true },
		externalId: { type: String, default: null },
		externalUrl: { type: String, default: null },
		error: { type: String, default: null },
	},
	{ timestamps: true, collection: cross_post_logs }
);

crossPostLogSchema.index({ userId: 1, createdAt: -1 });
crossPostLogSchema.index({ postId: 1 });

const CrossPostLog =
	mongoose.models.CrossPostLog ??
	mongoose.model(CrossPostLog, crossPostLogSchema);

export { CrossPostLog };
