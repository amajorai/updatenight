import mongoose from "mongoose";

const { Schema } = mongoose;

const UPDATE_REQUEST_REASONS = [
	"outdated-info",
	"wrong-pricing",
	"broken-links",
	"missing-features",
	"incorrect-description",
	"other",
] as const;

const updateRequestSchema = new Schema(
	{
		entryId: { type: Schema.Types.ObjectId, ref: "Entry", required: true },
		reasons: {
			type: [String],
			enum: UPDATE_REQUEST_REASONS,
			default: [],
		},
		comment: { type: String, maxlength: 2000 },
		status: {
			type: String,
			enum: ["pending", "reviewed", "resolved", "dismissed"],
			default: "pending",
		},
		userId: { type: Schema.Types.ObjectId, ref: "User" },
	},
	{ timestamps: true }
);

updateRequestSchema.index({ entryId: 1, status: 1 });
updateRequestSchema.index({ status: 1, createdAt: -1 });

const UpdateRequest =
	mongoose.models.UpdateRequest ??
	mongoose.model("UpdateRequest", updateRequestSchema);

export { UPDATE_REQUEST_REASONS, UpdateRequest };
