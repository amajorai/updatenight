import mongoose from "mongoose";

const { Schema } = mongoose;

// The networks the admin Socials page posts to through Treg (#139).
export const TREG_SOCIAL_PLATFORMS = [
	"x",
	"linkedin",
	"facebook",
	"instagram",
	"postiz",
] as const;

export type TregSocialPlatform = (typeof TREG_SOCIAL_PLATFORMS)[number];

const tregAccountSchema = new Schema(
	{
		id: { type: String, required: true },
		platform: {
			type: String,
			enum: TREG_SOCIAL_PLATFORMS,
			required: true,
		},
		label: { type: String, required: true },
		handle: { type: String, default: "" },
		tregConnectionId: { type: Number, default: null },
		resourceRef: { type: String, default: "" },
		enabled: { type: Boolean, default: true },
		defaultSuffix: { type: String, default: "" },
		maxLength: { type: Number, default: 280 },
		updatedAt: { type: Date, default: Date.now },
	},
	{ _id: false }
);

// One document (key "default"): the Treg sign-in, stored encrypted, and the
// accounts the admins post to.
const tregConfigSchema = new Schema(
	{
		key: { type: String, required: true, unique: true, default: "default" },
		baseUrl: { type: String, default: "https://treg.to" },
		encryptedToken: { type: String, default: null },
		tokenHint: { type: String, default: null },
		accountEmail: { type: String, default: null },
		orgSlug: { type: String, default: null },
		orgName: { type: String, default: null },
		connectedBy: { type: String, default: null },
		connectedAt: { type: Date, default: null },
		accounts: { type: [tregAccountSchema], default: [] },
	},
	{ timestamps: true, collection: "treg_configs" }
);

const TregConfig =
	mongoose.models.TregConfig ?? mongoose.model("TregConfig", tregConfigSchema);

export { TregConfig };
