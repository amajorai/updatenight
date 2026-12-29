import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * A photo a member uploaded for a post. Only the uploader can put it on a
 * post, and only on one: `postId` is null until then. The photo's address and
 * size are copied to the post, `key` (its name in the storage) never is.
 *
 * The record and the file stay when the post is deleted or the member takes
 * the photo back (`removedAt`), so nothing stored is ever lost by a click. A
 * photo taken back can not go on a post any more.
 */
const postUploadSchema = new Schema(
	{
		userId: { type: String, required: true },
		postId: { type: String, default: null },
		key: { type: String, required: true },
		url: { type: String, required: true },
		width: { type: Number, required: true },
		height: { type: Number, required: true },
		bytes: { type: Number, required: true },
		createdAt: { type: Date, required: true },
		removedAt: { type: Date, default: null },
	},
	{ collection: "post_uploads", versionKey: false }
);

// The uploads of a member that no post holds yet, oldest first.
postUploadSchema.index({ userId: 1, postId: 1, createdAt: 1 });

const PostUpload =
	mongoose.models.PostUpload ?? mongoose.model("PostUpload", postUploadSchema);

export type PostUploadRecord = mongoose.InferSchemaType<
	typeof postUploadSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { PostUpload };
