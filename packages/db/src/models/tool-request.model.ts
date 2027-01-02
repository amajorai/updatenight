import {
	TOOL_REQUEST_AI_VERDICTS,
	TOOL_REQUEST_KINDS,
	TOOL_REQUEST_PRICING,
	TOOL_REQUEST_STATUSES,
} from "@updatenight/types/tool-request";
import mongoose from "mongoose";

const { Schema } = mongoose;

const matchSchema = new Schema(
	{
		entryId: { type: String, required: true },
		kind: { type: String, required: true },
		name: { type: String, required: true },
		slug: { type: String, required: true },
	},
	{ _id: false }
);

const draftSchema = new Schema(
	{
		kind: { type: String, enum: TOOL_REQUEST_KINDS, required: true },
		name: { type: String, required: true },
		tagline: { type: String, default: "" },
		description: { type: String, default: "" },
		homepageUrl: { type: String, required: true },
		repoUrl: { type: String },
		docsUrl: { type: String },
		categories: { type: [String], default: [] },
		tags: { type: [String], default: [] },
		pricing: { type: String, enum: TOOL_REQUEST_PRICING, default: "unknown" },
	},
	{ _id: false }
);

const aiReviewSchema = new Schema(
	{
		state: { type: String, enum: ["done", "unavailable"], required: true },
		verdict: { type: String, enum: TOOL_REQUEST_AI_VERDICTS },
		reason: { type: String },
		model: { type: String },
		attemptedAt: { type: Date },
		reviewedAt: { type: Date },
	},
	{ _id: false }
);

const toolRequestSchema = new Schema(
	{
		url: { type: String, required: true },
		// The address reduced to host, path and query without tracking parts
		// (tool-request-dedupe.ts), so the same link asked twice is one
		// request. Older requests stored it without the query.
		urlKey: { type: String },
		name: { type: String },
		kind: { type: String, enum: TOOL_REQUEST_KINDS },
		ogTitle: { type: String },
		ogDescription: { type: String },
		ogImage: { type: String },
		userId: { type: String },
		note: { type: String },
		status: {
			type: String,
			enum: TOOL_REQUEST_STATUSES,
			default: "pending",
		},
		orgId: { type: String },
		// Set only by the billing webhook after the fast-track fee is paid.
		priority: { type: Boolean, default: false },
		priorityPaidAt: { type: Date },
		priorityOrderId: { type: String },
		// The AI check and the entry it drafted. Admins edit the draft.
		aiReview: { type: aiReviewSchema, default: undefined },
		draft: { type: draftSchema, default: undefined },
		// Who wrote the draft. The AI only replaces a draft built from the
		// request itself, never an admin's edit.
		draftSource: { type: String, enum: ["request", "ai", "admin"] },
		match: { type: matchSchema, default: undefined },
		// The decision: the entry an approval created, or why it was rejected.
		entry: { type: matchSchema, default: undefined },
		rejectionReason: { type: String },
		decidedAt: { type: Date },
		decidedBy: { type: String },
		// Set when the requester opens the answer on their page.
		decisionSeenAt: { type: Date },
	},
	{ timestamps: true }
);

// The review queue: paid fast-track requests that still wait come first.
toolRequestSchema.index({ status: 1, priority: -1, priorityPaidAt: 1 });
toolRequestSchema.index({ userId: 1, createdAt: -1 });
toolRequestSchema.index({ urlKey: 1, status: 1 });
// The AI check's daily cap counts recent attempts.
toolRequestSchema.index({ "aiReview.attemptedAt": -1 });

const ToolRequest =
	mongoose.models.ToolRequest ??
	mongoose.model("ToolRequest", toolRequestSchema);

export { ToolRequest };
