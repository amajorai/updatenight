import mongoose from "mongoose";

const { Schema } = mongoose;

// Update Night as an app on one Mastodon server. Servers clear away apps
// that nobody used, so one is only reused for some hours (registeredAt);
// each linked account keeps the credentials it was linked with.
const mastodonAppSchema = new Schema(
	{
		origin: { type: String, required: true },
		redirectUri: { type: String, required: true },
		sealedSecret: { type: String, required: true },
		registeredAt: { type: Date, required: true },
	},
	{ timestamps: true, collection: "mastodon_apps" }
);

mastodonAppSchema.index({ origin: 1, redirectUri: 1 }, { unique: true });

const MastodonApp =
	mongoose.models.MastodonApp ??
	mongoose.model("MastodonApp", mastodonAppSchema);

export { MastodonApp };
