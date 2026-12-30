import mongoose from "mongoose";
import {
	COMMUNITY_POST_RECORD_TYPES,
	postAttachmentSchema,
} from "./community-post.model.ts";

const { Schema } = mongoose;

/**
 * An earlier version of a post or reply, saved right before the version after
 * it took its place. The version a post shows now is on the post itself, with
 * its number in `edit`; a post without `edit` was never changed.
 *
 * What a version said never changes. The record stays when the post is
 * deleted, for moderators only, so it holds whose post it was. It goes with
 * the account of its author.
 */
const postRevisionSchema = new Schema(
	{
		postId: { type: String, required: true },
		// Counts up from 0, the version first posted.
		version: { type: Number, required: true },
		body: { type: String, default: "" },
		tags: { type: [String], default: [] },
		type: {
			type: String,
			enum: COMMUNITY_POST_RECORD_TYPES,
			required: true,
		},
		attachments: { type: [postAttachmentSchema], default: [] },
		// When this version was written, and by whom.
		at: { type: Date, required: true },
		by: { type: String, required: true },
		byStaff: { type: Boolean, default: false },
		// Written within minutes of posting: the versions before it are not shown.
		quick: { type: Boolean, default: false },
		authorId: { type: String, required: true },
		authorHandle: { type: String, required: true },
		authorName: { type: String, required: true },
		// A moderator took it out of the public history.
		removedAt: { type: Date, default: null },
		removedBy: { type: String, default: null },
	},
	{ collection: "post_revisions", versionKey: false }
);

// Of two edits at the same moment only one saves a version; the other finds it.
postRevisionSchema.index({ postId: 1, version: 1 }, { unique: true });
// All of one member, for the removal of the account.
postRevisionSchema.index({ authorId: 1 });

const PostRevision =
	mongoose.models.PostRevision ??
	mongoose.model("PostRevision", postRevisionSchema);

export type PostRevisionRecord = mongoose.InferSchemaType<
	typeof postRevisionSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { PostRevision };
