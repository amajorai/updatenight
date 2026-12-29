import mongoose from "mongoose";

const { Schema } = mongoose;

export const POST_CHECK_RESULTS = ["ok", "held", "failed"] as const;

/**
 * What the automatic check said about one post. `textHash` names the text it
 * read, so an edited post is read again and an unchanged one is not, also
 * after an admin shows a held post again.
 */
const postCheckSchema = new Schema(
	{
		postId: { type: String, required: true, unique: true },
		textHash: { type: String, required: true },
		result: { type: String, enum: POST_CHECK_RESULTS, required: true },
		// Failed tries on this text; the check stops after a few.
		tries: { type: Number, default: 0 },
	},
	{ timestamps: true, versionKey: false }
);

const PostCheck =
	mongoose.models.PostCheck ?? mongoose.model("PostCheck", postCheckSchema);

export type PostCheckRecord = mongoose.InferSchemaType<
	typeof postCheckSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { PostCheck };
