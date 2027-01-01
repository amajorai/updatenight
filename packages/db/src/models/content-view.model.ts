import mongoose from "mongoose";

const { Schema } = mongoose;

export const CONTENT_VIEW_KINDS = ["post", "news", "profile"] as const;
export type ContentViewKind = (typeof CONTENT_VIEW_KINDS)[number];

// One open of a community post, news story or profile page. Entry opens live in
// View; both expire after 90 days, so stats reach back 90 days at most.
const contentViewSchema = new Schema(
	{
		kind: { type: String, enum: CONTENT_VIEW_KINDS, required: true },
		targetId: { type: Schema.Types.ObjectId, required: true },
		userId: { type: String, default: null },
		ipHash: { type: String, default: null },
		// Two letters ("SG"), null while not known. Never anything finer.
		country: { type: String, default: null },
		dedupKey: { type: String },
	},
	{ timestamps: true }
);

// TTL: auto-delete after 90 days
contentViewSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7_776_000 });
contentViewSchema.index({ kind: 1, targetId: 1, createdAt: -1 });

const ContentView =
	mongoose.models.ContentView ??
	mongoose.model("ContentView", contentViewSchema);

export { ContentView };
