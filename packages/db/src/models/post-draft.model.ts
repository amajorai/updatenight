import {
	COMMUNITY_POST_TYPES,
	POST_DRAFT_MAX_LENGTH,
} from "@updatenight/types";
import mongoose from "mongoose";

const { Schema } = mongoose;

const photoSchema = new Schema(
	{
		alt: { type: String, default: "" },
		id: { type: String, required: true },
		name: { type: String, default: "" },
		url: { type: String, required: true },
	},
	{ _id: false, versionKey: false }
);

/**
 * A post its writer saved to finish later ("Save draft" in the composer).
 * Only the writer reads it: every query names `userId`. It goes when the post
 * is posted, when the writer deletes it, and with the account
 * (packages/auth/src/index.ts). `key` is made in the browser, so saving the
 * same draft again changes it instead of adding a second one.
 *
 * `photos` are finished uploads. Nothing else refers to them until the post
 * is posted, so a clean-up of unused uploads has to look here too.
 */
const postDraftSchema = new Schema(
	{
		userId: { type: String, required: true },
		key: { type: String, required: true },
		markdown: { type: String, default: "", maxlength: POST_DRAFT_MAX_LENGTH },
		type: { type: String, enum: COMMUNITY_POST_TYPES, required: true },
		projectId: { type: String, default: null },
		photos: { type: [photoSchema], default: [] },
		allowReactions: { type: Boolean },
		savedAt: { type: Date, required: true },
	},
	{ collection: "post_drafts", versionKey: false }
);

postDraftSchema.index({ userId: 1, key: 1 }, { unique: true });
// The writer's drafts, newest first.
postDraftSchema.index({ userId: 1, savedAt: -1 });

const PostDraft =
	mongoose.models.PostDraft ?? mongoose.model("PostDraft", postDraftSchema);

export type PostDraftRecord = mongoose.InferSchemaType<
	typeof postDraftSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { PostDraft };
