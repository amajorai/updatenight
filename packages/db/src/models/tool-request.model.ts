import mongoose from "mongoose";

const { Schema } = mongoose;

const toolRequestSchema = new Schema(
	{
		url: { type: String, required: true },
		ogTitle: { type: String },
		ogDescription: { type: String },
		ogImage: { type: String },
		userId: { type: String },
		note: { type: String },
		status: {
			type: String,
			enum: ["pending", "reviewed"],
			default: "pending",
		},
		orgId: { type: String },
	},
	{ timestamps: true }
);

const ToolRequest =
	mongoose.models.ToolRequest ??
	mongoose.model("ToolRequest", toolRequestSchema);

export { ToolRequest };
