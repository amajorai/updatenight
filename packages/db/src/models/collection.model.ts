import mongoose from "mongoose";

const { Schema } = mongoose;

const collectionSchema = new Schema(
	{
		userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
		name: { type: String, required: true, maxlength: 100 },
		// Slot of a folder under the folder limit of free accounts, 0 to
		// freeFolderMax - 1. Written only by the personal library; the unique
		// index below is what holds the limit.
		freeFolderSlot: { type: Number, min: 0, select: false },
	},
	{
		timestamps: true,
		// The slot is bookkeeping, not part of a folder as clients see it.
		toJSON: {
			transform: (_document, folder: Record<string, unknown>) => {
				const { freeFolderSlot: _slot, ...visible } = folder;
				return visible;
			},
		},
	}
);

collectionSchema.index({ userId: 1, createdAt: -1 });
// Folder limit of free accounts: one folder per user and slot
collectionSchema.index(
	{ userId: 1, freeFolderSlot: 1 },
	{
		unique: true,
		partialFilterExpression: { freeFolderSlot: { $exists: true } },
	}
);

const Collection =
	mongoose.models.Collection ?? mongoose.model("Collection", collectionSchema);

export { Collection };
