import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One picture a backfill changed on an entry, with the values before and
 * after, so the change can be taken back (picture-changes.ts of the scraper).
 */
const entryPictureChangeSchema = new Schema(
	{
		entryId: { type: Schema.Types.ObjectId, ref: "Entry", required: true },
		/** The cover fields, or the preview of a component. */
		job: { type: String, enum: ["cover", "preview"], required: true },
		before: { type: Schema.Types.Mixed, required: true },
		after: { type: Schema.Types.Mixed, required: true },
		/**
		 * written: stored on the entry. left: the entry was edited first, so
		 * nothing was stored. undone: taken back. kept: somebody edited the entry
		 * since, so the undo left it alone.
		 */
		state: {
			type: String,
			enum: ["written", "left", "undone", "kept"],
			default: "written",
			required: true,
		},
	},
	{ minimize: false, timestamps: true }
);

// The undo takes the newest changes of a job first.
entryPictureChangeSchema.index({ job: 1, state: 1, _id: -1 });

export type EntryPictureChangeRecord = mongoose.InferSchemaType<
	typeof entryPictureChangeSchema
> & { _id: mongoose.Types.ObjectId };

const EntryPictureChange =
	mongoose.models.EntryPictureChange ??
	mongoose.model("EntryPictureChange", entryPictureChangeSchema);

export { EntryPictureChange };
