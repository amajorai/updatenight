import mongoose from "mongoose";

const { Schema } = mongoose;

const viewSchema = new Schema(
	{
		dedupKey: { type: String },
		entryId: { type: Schema.Types.ObjectId, ref: "Entry", required: true },
		userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
		ipHash: { type: String, default: null },
	},
	{ timestamps: true }
);

// TTL: auto-delete after 90 days
viewSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7_776_000 });
// Fast aggregation for trending
viewSchema.index({ entryId: 1, createdAt: -1 });
// Dedup check per user
viewSchema.index({ entryId: 1, userId: 1, createdAt: -1 });
// Dedup check per ip hash
viewSchema.index({ entryId: 1, ipHash: 1, createdAt: -1 });
// What one person viewed, newest first: the signals of For You
viewSchema.index({ userId: 1, createdAt: -1 });

const View = mongoose.models.View ?? mongoose.model("View", viewSchema);

export { View };
