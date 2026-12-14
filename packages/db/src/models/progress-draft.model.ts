import {
	PROGRESS_DRAFT_MAX_LENGTH,
	PROGRESS_DRAFT_PROJECT_MAX,
	PROGRESS_DRAFT_SOURCES,
	PROGRESS_DRAFT_STATES,
} from "@updatenight/types/progress";
import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * A progress post a member's coding agent drafted through the `un` CLI or
 * the MCP server (packages/types/src/progress.ts). It never posts by itself:
 * only its owner moves it from "pending" to "posted" (the approve route
 * claims it with one conditional write, so it posts at most once) or to
 * "discarded". `expiresAt` lets the TTL index remove a draft: a pending one
 * 30 days after it was written, a decided one a week after the decision.
 */
const progressDraftSchema = new Schema(
	{
		userId: { type: String, required: true },
		body: {
			type: String,
			required: true,
			trim: true,
			maxlength: PROGRESS_DRAFT_MAX_LENGTH,
		},
		project: {
			type: String,
			default: null,
			maxlength: PROGRESS_DRAFT_PROJECT_MAX,
		},
		source: { type: String, enum: PROGRESS_DRAFT_SOURCES, required: true },
		status: {
			type: String,
			enum: PROGRESS_DRAFT_STATES,
			required: true,
			default: "pending",
		},
		postId: { type: String, default: null },
		decidedAt: { type: Date, default: null },
		expiresAt: { type: Date, required: true },
	},
	{ timestamps: true, versionKey: false }
);

// The owner's pending drafts, newest first, and the daily count of new ones.
progressDraftSchema.index({ userId: 1, status: 1, createdAt: -1 });
progressDraftSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const ProgressDraft =
	mongoose.models.ProgressDraft ??
	mongoose.model("ProgressDraft", progressDraftSchema);

export type ProgressDraftRecord = mongoose.InferSchemaType<
	typeof progressDraftSchema
> & {
	_id: mongoose.Types.ObjectId;
	createdAt: Date;
};

export { ProgressDraft };
