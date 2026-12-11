import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * What a signed-in person told Update Night they love: the picks of the
 * onboarding, one document per account. Only the id, kind and the moment of
 * each pick are kept; the name, logo and link are read from the entry or
 * news outlet when the picks are asked for, so they never go stale.
 */
export const SELF_LIBRARY_PICK_KINDS = [
	"tool",
	"mcp",
	"skill",
	"component-library",
	"outlet",
] as const;

const pickSchema = new Schema(
	{
		id: { type: String, required: true },
		kind: { type: String, enum: SELF_LIBRARY_PICK_KINDS, required: true },
		pickedAt: { type: Date, required: true },
	},
	{ _id: false }
);

const selfLibrarySchema = new Schema(
	{
		userId: { type: String, required: true },
		picks: { type: [pickSchema], default: [] },
		// When the onboarding was finished or skipped to the end; set once.
		completedAt: { type: Date, default: null },
	},
	{ timestamps: true, versionKey: false }
);

// One self library per account.
selfLibrarySchema.index({ userId: 1 }, { unique: true });

const SelfLibrary =
	mongoose.models.SelfLibrary ??
	mongoose.model("SelfLibrary", selfLibrarySchema);

export type SelfLibraryRecord = mongoose.InferSchemaType<
	typeof selfLibrarySchema
> & { _id: mongoose.Types.ObjectId };

export { SelfLibrary };
