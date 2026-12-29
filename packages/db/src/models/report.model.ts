import mongoose from "mongoose";
import {
	REPORT_REASONS,
	REPORT_STATUSES,
	REPORT_TARGETS,
} from "../report-kinds.ts";

const { Schema } = mongoose;

// A copy of a reported direct message and the few before it. The review reads
// this copy and nothing else: no admin route opens a conversation.
const reportedMessageSchema = new Schema(
	{
		authorHandle: { type: String, default: "" },
		authorId: { type: String, required: true },
		authorName: { type: String, required: true },
		body: { type: String, required: true },
		context: {
			type: [
				{
					_id: false,
					// Written by the author of the reported message, not the reporter.
					byAuthor: { type: Boolean, required: true },
					body: { type: String, required: true },
				},
			],
			default: [],
		},
		sentAt: { type: Date, required: true },
	},
	{ _id: false }
);

// One person's report of a post, a reply, a news story, a catalog entry or a
// direct message.
// A person holds at most one report per target: reporting it again updates
// the reason and the note. Admins review the open reports grouped by target.
const reportSchema = new Schema(
	{
		reporterId: { type: String, required: true },
		targetType: { type: String, enum: REPORT_TARGETS, required: true },
		targetId: { type: String, required: true },
		// The post that holds a reported reply; the post itself for a post.
		postId: { type: String },
		reason: { type: String, enum: REPORT_REASONS, required: true },
		note: { type: String, trim: true, maxlength: 500 },
		// Only on a report of a direct message.
		message: { type: reportedMessageSchema },
		status: {
			type: String,
			enum: REPORT_STATUSES,
			default: "open",
		},
		resolvedBy: { type: String },
		resolvedAt: { type: Date },
	},
	{ timestamps: true }
);

reportSchema.index(
	{ reporterId: 1, targetType: 1, targetId: 1 },
	{ unique: true }
);
reportSchema.index({ status: 1, targetType: 1, targetId: 1 });
reportSchema.index({ status: 1, createdAt: -1 });

const Report = mongoose.models.Report ?? mongoose.model("Report", reportSchema);

export type ReportRecord = mongoose.InferSchemaType<typeof reportSchema> & {
	_id: mongoose.Types.ObjectId;
};

export { Report };
