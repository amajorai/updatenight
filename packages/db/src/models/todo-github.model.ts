import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * A member's choice to add their closed issues and merged pull requests to
 * their todo list. No record means off. `githubId` is the account id their
 * GitHub sign-in proved. Nothing from before `enabledAt` is ever imported.
 * `nextRunAt` is when the sync looks at this member next; it stays set after
 * a switch off while imported items are kept, so an item still goes when its
 * repository turns private.
 */
const todoGithubSchema = new Schema(
	{
		userId: { type: String, required: true, unique: true },
		enabled: { type: Boolean, required: true, default: false },
		enabledAt: { type: Date, default: null },
		githubId: { type: String, default: null },
		// Set while a run had more to read than its limit: the next run looks for
		// items finished since `behindSince` and goes on at the ones changed from
		// `behindFrom`.
		behindFrom: { type: Date, default: null },
		behindSince: { type: Date, default: null },
		lastSyncedAt: { type: Date, default: null },
		nextRunAt: { type: Date, default: null },
		// The GitHub link went away, so the sync switched itself off.
		unlinked: { type: Boolean, default: false },
	},
	{ timestamps: true, versionKey: false }
);

todoGithubSchema.index({ nextRunAt: 1 });

const TodoGithub =
	mongoose.models.TodoGithub ?? mongoose.model("TodoGithub", todoGithubSchema);

export type TodoGithubRecord = mongoose.InferSchemaType<
	typeof todoGithubSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { TodoGithub };
