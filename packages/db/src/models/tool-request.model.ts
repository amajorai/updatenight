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
		// Set only by the billing webhook after the fast-track fee is paid.
		priority: { type: Boolean, default: false },
		priorityPaidAt: { type: Date },
		priorityOrderId: { type: String },
	},
	{ timestamps: true }
);

// The review queue: paid fast-track requests that still wait come first.
toolRequestSchema.index({ status: 1, priority: -1, priorityPaidAt: 1 });
toolRequestSchema.index({ userId: 1, createdAt: -1 });

const ToolRequest =
	mongoose.models.ToolRequest ??
	mongoose.model("ToolRequest", toolRequestSchema);

export { ToolRequest };
