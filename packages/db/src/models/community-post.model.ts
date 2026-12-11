import mongoose from "mongoose";

const { Schema } = mongoose;

/** A reply, as posts and the automatic feed rows (news, tools) keep them. */
export const commentSchema = new Schema(
	{
		authorId: { type: String, required: true },
		authorHandle: { type: String, required: true },
		authorName: { type: String, required: true },
		body: { type: String, required: true, trim: true, maxlength: 800 },
		createdAt: { type: Date, default: Date.now },
		// Replies saved before reply likes have no list; they read as liked by nobody.
		likedBy: { type: [String], default: [] },
		// The reply this one answers. Threads are one level deep, as on
		// Instagram: an answer to an answer joins the first reply's thread.
		parentId: { type: String },
	},
	{ _id: true, versionKey: false }
);

const communityPostSchema = new Schema(
	{
		authorId: { type: String, required: true, index: true },
		authorHandle: { type: String, required: true },
		authorName: { type: String, required: true },
		ownerPublic: { type: Boolean, required: true, default: true },
		type: {
			type: String,
			enum: ["launch", "build-update", "discussion"],
			required: true,
		},
		body: { type: String, required: true, trim: true, maxlength: 2000 },
		projectId: { type: String },
		tags: { type: [String], default: [] },
		likedBy: { type: [String], default: [] },
		comments: { type: [commentSchema], default: [] },
		status: {
			type: String,
			enum: ["published", "hidden"],
			default: "published",
		},
	},
	{ timestamps: true }
);

communityPostSchema.index({ status: 1, ownerPublic: 1, createdAt: -1 });
communityPostSchema.index({
	status: 1,
	ownerPublic: 1,
	likedBy: 1,
	createdAt: -1,
});

const CommunityPost =
	mongoose.models.CommunityPost ??
	mongoose.model("CommunityPost", communityPostSchema);

export type CommunityPostRecord = mongoose.InferSchemaType<
	typeof communityPostSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { CommunityPost };
