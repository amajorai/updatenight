import mongoose from "mongoose";

const { Schema } = mongoose;

// A Mastodon link that waits for the member to come back from their server.
// Taken once, by the member who started it, and gone after a few minutes.
const socialLinkStateSchema = new Schema(
	{
		stateHash: { type: String, required: true },
		userId: { type: String, required: true },
		origin: { type: String, required: true },
		// The PKCE verifier and the app's credentials, sealed.
		sealedSecret: { type: String, required: true },
		expiresAt: { type: Date, required: true },
	},
	{ timestamps: true, collection: "social_link_states" }
);

socialLinkStateSchema.index({ stateHash: 1 }, { unique: true });
socialLinkStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const SocialLinkState =
	mongoose.models.SocialLinkState ??
	mongoose.model("SocialLinkState", socialLinkStateSchema);

export { SocialLinkState };
