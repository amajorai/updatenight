import {
	AGENT_ACTION_KINDS,
	AGENT_ACTION_STATES,
	AGENT_WRITE_TOOL_NAMES,
} from "@updatenight/types/agent";
import mongoose from "mongoose";

const { Schema } = mongoose;

// A decided or expired action stays a week after it expired, so the chat
// history can still name its outcome, then the TTL index removes it.
const KEEP_AFTER_EXPIRY_SECONDS = 7 * 24 * 60 * 60;

const changeSchema = new Schema(
	{
		label: { type: String, required: true, maxlength: 80 },
		before: { type: String, maxlength: 2000 },
		after: { type: String, required: true, maxlength: 2000 },
	},
	{ _id: false, versionKey: false }
);

const resultSchema = new Schema(
	{
		summary: { type: String, required: true, maxlength: 300 },
		activityId: { type: String },
		undoable: { type: Boolean, default: false },
	},
	{ _id: false, versionKey: false }
);

/**
 * A change the agent wants to make for a member. It waits for the member's
 * approval and is applied at most once: the approve route claims it with a
 * single conditional write on (id, owner, status pending, not expired).
 * `args` are the validated, size-bounded arguments of the tool; they are
 * parsed again by the tool before it runs.
 */
const agentPendingActionSchema = new Schema(
	{
		userId: { type: String, required: true },
		kind: { type: String, enum: AGENT_ACTION_KINDS, required: true },
		tool: { type: String, enum: AGENT_WRITE_TOOL_NAMES, required: true },
		args: { type: Schema.Types.Mixed, required: true },
		title: { type: String, required: true, maxlength: 200 },
		changes: { type: [changeSchema], default: [] },
		undo: { type: Boolean, required: true },
		status: {
			type: String,
			enum: AGENT_ACTION_STATES,
			required: true,
			default: "pending",
		},
		expiresAt: { type: Date, required: true },
		decidedAt: { type: Date },
		result: { type: resultSchema },
	},
	{ timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

agentPendingActionSchema.index({ userId: 1, status: 1, expiresAt: 1 });
agentPendingActionSchema.index(
	{ expiresAt: 1 },
	{ expireAfterSeconds: KEEP_AFTER_EXPIRY_SECONDS }
);

const AgentPendingAction =
	mongoose.models.AgentPendingAction ??
	mongoose.model("AgentPendingAction", agentPendingActionSchema);

export type AgentPendingActionRecord = mongoose.InferSchemaType<
	typeof agentPendingActionSchema
> & {
	_id: mongoose.Types.ObjectId;
	createdAt: Date;
};

export { AgentPendingAction };
