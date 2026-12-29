import {
	TODO_GITHUB_KINDS,
	TODO_MAX_LENGTH,
	TODO_SOURCES,
} from "@updatenight/types/todos";
import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One item of a member's public todo list (packages/types/src/todos.ts). An
 * imported item carries GitHub's own id of the issue or pull request as
 * `sourceKey`, unique per member, so it is added once. Three things take an
 * item off the list without deleting it: an admin hid it (`hiddenAt`), its
 * repository is no longer public (`repoHidden`, undone when it is public
 * again), or its owner removed an imported one (`removedAt`, kept without
 * its text so the next sync does not bring it back).
 */
const todoItemSchema = new Schema(
	{
		userId: { type: String, required: true },
		text: {
			type: String,
			required: true,
			trim: true,
			maxlength: TODO_MAX_LENGTH,
		},
		projectId: { type: String, default: null },
		doneAt: { type: Date, default: null },
		source: {
			type: String,
			enum: TODO_SOURCES,
			required: true,
			default: "manual",
		},
		sourceKey: { type: String },
		sourceKind: { type: String, enum: TODO_GITHUB_KINDS },
		sourceRepo: { type: String },
		sourceRepoId: { type: String },
		sourceUrl: { type: String },
		hiddenAt: { type: Date, default: null },
		removedAt: { type: Date, default: null },
		repoHidden: { type: Boolean, default: false },
	},
	{ timestamps: true, versionKey: false }
);

// The open items (doneAt null) and the finished ones, latest first.
todoItemSchema.index({ userId: 1, doneAt: -1, _id: -1 });
todoItemSchema.index(
	{ userId: 1, sourceKey: 1 },
	{
		partialFilterExpression: { sourceKey: { $type: "string" } },
		unique: true,
	}
);

const TodoItem =
	mongoose.models.TodoItem ?? mongoose.model("TodoItem", todoItemSchema);

export type TodoItemRecord = mongoose.InferSchemaType<typeof todoItemSchema> & {
	_id: mongoose.Types.ObjectId;
	createdAt: Date;
};

export { TodoItem };
