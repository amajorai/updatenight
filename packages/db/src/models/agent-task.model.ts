import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One task the AI chat handed to a subagent. `taskId` is the id of the tool
 * call in the main thread that started it, so the task card in a saved chat
 * finds it again after a reload. Every read and write carries the member's
 * id. A task runs on the server on its own: it keeps going when the page
 * that asked for it goes away, and its steps and result are written here as
 * they happen.
 */
const agentTaskStepSchema = new Schema(
	{
		tool: { type: String, required: true, maxlength: 40 },
		label: { type: String, required: true, maxlength: 200 },
		count: { type: Number },
		failed: { type: Boolean, default: false },
	},
	{ _id: false }
);

const agentTaskSchema = new Schema(
	{
		userId: { type: String, required: true },
		taskId: { type: String, required: true, maxlength: 200 },
		chatId: { type: String, maxlength: 64 },
		title: { type: String, required: true, maxlength: 120 },
		state: {
			type: String,
			enum: ["running", "done", "failed"],
			required: true,
		},
		steps: { type: [agentTaskStepSchema], default: [] },
		result: { type: String, default: "", maxlength: 8000 },
		error: { type: String, maxlength: 300 },
		finishedAt: { type: Date },
	},
	{ timestamps: true, versionKey: false }
);

agentTaskSchema.index({ userId: 1, taskId: 1 }, { unique: true });

const AgentTask =
	mongoose.models.AgentTask ?? mongoose.model("AgentTask", agentTaskSchema);

export { AgentTask };
