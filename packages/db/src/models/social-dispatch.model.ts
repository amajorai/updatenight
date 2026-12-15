import mongoose from "mongoose";
import { TREG_SOCIAL_PLATFORMS } from "./treg-config.model.ts";

const { Schema } = mongoose;

const dispatchResultSchema = new Schema(
	{
		accountId: { type: String, required: true },
		platform: { type: String, enum: TREG_SOCIAL_PLATFORMS, required: true },
		label: { type: String, required: true },
		status: { type: String, enum: ["sent", "failed"], required: true },
		externalId: { type: String, default: null },
		externalUrl: { type: String, default: null },
		error: { type: String, default: null },
		costUsd: { type: Number, default: null },
		sentAt: { type: Date, default: Date.now },
	},
	{ _id: false }
);

// One post an admin sent from /admin/socials, with one result per account.
const socialDispatchSchema = new Schema(
	{
		actorId: { type: String, required: true },
		text: { type: String, required: true },
		linkUrl: { type: String, default: null },
		mediaUrl: { type: String, default: null },
		results: { type: [dispatchResultSchema], default: [] },
	},
	{ timestamps: true, collection: "social_dispatches" }
);

socialDispatchSchema.index({ createdAt: -1 });

const SocialDispatch =
	mongoose.models.SocialDispatch ??
	mongoose.model("SocialDispatch", socialDispatchSchema);

export { SocialDispatch };
