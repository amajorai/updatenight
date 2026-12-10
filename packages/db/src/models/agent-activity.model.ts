import {
	AGENT_ACTION_KINDS,
	AGENT_WRITE_TOOL_NAMES,
} from "@updatenight/types/agent";
import mongoose from "mongoose";

const { Schema } = mongoose;

const entitySchema = new Schema(
	{
		kind: { type: String, required: true, maxlength: 40 },
		id: { type: String, required: true, maxlength: 64 },
	},
	{ _id: false, versionKey: false }
);

/**
 * One change the agent made for a member, newest first in the popup's
 * Activity tab. `undo` holds what the tool needs to reverse the change, or
 * null when it cannot be undone; it never leaves the server. Undo is single
 * use: it claims the row by setting `undoneAt` where it is still null.
 */
const agentActivitySchema = new Schema(
	{
		userId: { type: String, required: true },
		kind: { type: String, enum: AGENT_ACTION_KINDS, required: true },
		tool: { type: String, enum: AGENT_WRITE_TOOL_NAMES, required: true },
		actionId: { type: String, required: true },
		sentence: { type: String, required: true, maxlength: 300 },
		entity: { type: entitySchema, required: true },
		undo: { type: Schema.Types.Mixed, default: null },
		undoneAt: { type: Date, default: null },
	},
	{
		timestamps: { createdAt: true, updatedAt: false },
		versionKey: false,
		minimize: false,
	}
);

agentActivitySchema.index({ userId: 1, createdAt: -1, _id: -1 });

const AgentActivity =
	mongoose.models.AgentActivity ??
	mongoose.model("AgentActivity", agentActivitySchema);

export type AgentActivityRecord = mongoose.InferSchemaType<
	typeof agentActivitySchema
> & {
	_id: mongoose.Types.ObjectId;
	createdAt: Date;
};

export { AgentActivity };
